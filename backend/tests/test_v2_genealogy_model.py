import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from database import Base, get_db
from main import app
from app.models.user import User
from app.utils.auth import get_current_user


class V2GenealogyModelTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        cls.SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=cls.engine)
        Base.metadata.create_all(bind=cls.engine)
        cls.client = TestClient(app)

        def override_get_db():
            db = cls.SessionLocal()
            try:
                yield db
            finally:
                db.close()

        def override_get_current_user():
            return SimpleNamespace(id=1, email="tester@example.com")

        app.dependency_overrides[get_db] = override_get_db
        app.dependency_overrides[get_current_user] = override_get_current_user

    @classmethod
    def tearDownClass(cls):
        app.dependency_overrides.clear()
        Base.metadata.drop_all(bind=cls.engine)
        cls.engine.dispose()

    def setUp(self):
        Base.metadata.drop_all(bind=self.engine)
        Base.metadata.create_all(bind=self.engine)
        with self.SessionLocal() as db:
            db.add(User(id=1, email="tester@example.com", password="hashed"))
            db.commit()

    def create_tree(self):
        response = self.client.post("/trees", json={"name": "V2 Tree"})
        self.assertEqual(response.status_code, 201, response.text)
        return response.json()

    def create_person(self, tree_id, name, gender="male", progenitor_ids=None, birth_date="1980-01-01"):
        payload = {"name": name, "gender": gender, "birth_date": birth_date}
        if progenitor_ids is not None:
            payload["progenitor_ids"] = progenitor_ids
        response = self.client.post(f"/trees/{tree_id}/persons", json=payload)
        self.assertEqual(response.status_code, 201, response.text)
        return response.json()

    def set_founders(self, tree_id, founder_1_id=None, founder_2_id=None):
        return self.client.put(
            f"/trees/{tree_id}/founders",
            json={
                "founder_person_1_id": founder_1_id,
                "founder_person_2_id": founder_2_id,
            },
        )

    def test_option_a_allows_people_without_progenitors_before_declaring_founders(self):
        tree = self.create_tree()
        founder_1 = self.create_person(tree["id"], "Ana", gender="female")
        founder_2 = self.create_person(tree["id"], "Luis", gender="male")

        response = self.set_founders(tree["id"], founder_1["id"], founder_2["id"])

        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["founder_person_1_id"], founder_1["id"])
        self.assertEqual(response.json()["founder_person_2_id"], founder_2["id"])
        self.assertEqual(response.json()["root_person_id"], founder_1["id"])

    def test_tree_public_theme_defaults_and_validates_allowed_values(self):
        tree = self.create_tree()
        self.assertEqual(tree["public_theme"], "amber")

        response = self.client.put(f"/trees/{tree['id']}", json={"public_theme": "rose"})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["public_theme"], "rose")
        self.assertEqual(response.json()["name"], "Familia V2 Tree")

        shared_response = self.client.get(f"/share/{tree['share_token']}")
        self.assertEqual(shared_response.status_code, 200, shared_response.text)
        self.assertEqual(shared_response.json()["tree"]["public_theme"], "rose")

        invalid_response = self.client.put(f"/trees/{tree['id']}", json={"public_theme": "neon"})
        self.assertEqual(invalid_response.status_code, 422, invalid_response.text)

    def test_tree_name_is_normalized_with_family_prefix_on_create_and_update(self):
        response = self.client.post("/trees", json={"name": "Romero Ramírez"})
        self.assertEqual(response.status_code, 201, response.text)
        self.assertEqual(response.json()["name"], "Familia Romero Ramírez")

        lowercase_response = self.client.post("/trees", json={"name": "familia González"})
        self.assertEqual(lowercase_response.status_code, 201, lowercase_response.text)
        self.assertEqual(lowercase_response.json()["name"], "Familia González")

        update_response = self.client.put(
            f"/trees/{response.json()['id']}",
            json={"name": "Enríquez"},
        )
        self.assertEqual(update_response.status_code, 200, update_response.text)
        self.assertEqual(update_response.json()["name"], "Familia Enríquez")

    def test_tree_descendant_stats_count_all_generations_without_duplicates(self):
        tree = self.create_tree()
        founder_1 = self.create_person(tree["id"], "Ana", gender="female")
        founder_2 = self.create_person(tree["id"], "Luis", gender="male")
        self.assertEqual(self.set_founders(tree["id"], founder_1["id"], founder_2["id"]).status_code, 200)

        shared_child = self.create_person(
            tree["id"],
            "Carlos",
            progenitor_ids=[founder_1["id"], founder_2["id"]],
        )
        founder_1_child = self.create_person(tree["id"], "Marta", gender="female", progenitor_ids=[founder_1["id"]])
        founder_2_child = self.create_person(tree["id"], "Pedro", progenitor_ids=[founder_2["id"]])
        grandchild = self.create_person(tree["id"], "Nora", gender="female", progenitor_ids=[shared_child["id"]])
        great_grandchild = self.create_person(tree["id"], "Leo", progenitor_ids=[grandchild["id"]])
        self.create_person(tree["id"], "Suelta", gender="female")

        response = self.client.get(f"/trees/{tree['id']}")
        self.assertEqual(response.status_code, 200, response.text)
        payload = response.json()
        self.assertEqual(payload["descendants_total"], 5)
        self.assertEqual(
            payload["descendants_by_generation"],
            [
                {"generation": 1, "count": 3},
                {"generation": 2, "count": 1},
                {"generation": 3, "count": 1},
            ],
        )

        people_response = self.client.get(f"/trees/{tree['id']}/persons")
        self.assertEqual(people_response.status_code, 200, people_response.text)
        people_by_id = {person["id"]: person for person in people_response.json()}

        self.assertEqual(people_by_id[founder_1["id"]]["descendants_total"], 5)
        self.assertEqual(people_by_id[founder_2["id"]]["descendants_total"], 5)
        self.assertEqual(people_by_id[shared_child["id"]]["descendants_total"], 2)
        self.assertEqual(
            people_by_id[shared_child["id"]]["descendants_by_generation"],
            [
                {"generation": 1, "count": 1},
                {"generation": 2, "count": 1},
            ],
        )
        self.assertEqual(people_by_id[founder_1_child["id"]]["descendants_total"], 0)
        self.assertEqual(people_by_id[founder_2_child["id"]]["descendants_total"], 0)
        self.assertEqual(people_by_id[great_grandchild["id"]]["descendants_total"], 0)

    def test_external_progenitor_stats_do_not_apply_but_child_counts_for_nucleus(self):
        tree = self.create_tree()
        founder_1 = self.create_person(tree["id"], "Ana", gender="female")
        founder_2 = self.create_person(tree["id"], "Luis", gender="male")
        self.assertEqual(self.set_founders(tree["id"], founder_1["id"], founder_2["id"]).status_code, 200)
        child = self.create_person(tree["id"], "Carlos", progenitor_ids=[founder_1["id"], founder_2["id"]])
        external = self.create_person(tree["id"], "Sofia", gender="female")
        external_child = self.create_person(tree["id"], "Nora", gender="female", progenitor_ids=[child["id"], external["id"]])

        tree_response = self.client.get(f"/trees/{tree['id']}")
        self.assertEqual(tree_response.status_code, 200, tree_response.text)
        self.assertEqual(tree_response.json()["descendants_total"], 2)
        self.assertEqual(
            tree_response.json()["descendants_by_generation"],
            [
                {"generation": 1, "count": 1},
                {"generation": 2, "count": 1},
            ],
        )

        people_response = self.client.get(f"/trees/{tree['id']}/persons")
        self.assertEqual(people_response.status_code, 200, people_response.text)
        people_by_id = {person["id"]: person for person in people_response.json()}
        self.assertIsNone(people_by_id[external["id"]]["descendants_total"])
        self.assertEqual(people_by_id[external["id"]]["descendants_by_generation"], [])
        self.assertEqual(people_by_id[external_child["id"]]["descendants_total"], 0)

    def test_person_can_have_two_progenitors_and_response_exposes_ids(self):
        tree = self.create_tree()
        founder_1 = self.create_person(tree["id"], "Ana", gender="female")
        founder_2 = self.create_person(tree["id"], "Luis", gender="male")
        self.assertEqual(self.set_founders(tree["id"], founder_1["id"], founder_2["id"]).status_code, 200)

        child = self.create_person(
            tree["id"],
            "Carlos",
            gender="male",
            progenitor_ids=[founder_1["id"], founder_2["id"]],
        )

        response = self.client.get(f"/trees/{tree['id']}/persons")
        self.assertEqual(response.status_code, 200, response.text)
        people_by_id = {person["id"]: person for person in response.json()}
        self.assertEqual(people_by_id[child["id"]]["progenitor_ids"], [founder_1["id"], founder_2["id"]])
        self.assertEqual(people_by_id[child["id"]]["parent_id"], founder_1["id"])

    def test_rejects_more_than_two_progenitors(self):
        tree = self.create_tree()
        founder_1 = self.create_person(tree["id"], "Ana", gender="female")
        founder_2 = self.create_person(tree["id"], "Luis", gender="male")
        self.assertEqual(self.set_founders(tree["id"], founder_1["id"], founder_2["id"]).status_code, 200)
        child = self.create_person(tree["id"], "Carlos", progenitor_ids=[founder_1["id"], founder_2["id"]])
        third_parent = self.create_person(tree["id"], "Marta", gender="female", progenitor_ids=[founder_1["id"]])

        response = self.client.put(
            f"/trees/{tree['id']}/persons/{child['id']}",
            json={"progenitor_ids": [founder_1["id"], founder_2["id"], third_parent["id"]]},
        )

        self.assertEqual(response.status_code, 400, response.text)
        self.assertIn("más de dos progenitores", response.json()["detail"])

    def test_rejects_two_progenitors_with_same_gender(self):
        tree = self.create_tree()
        founder_1 = self.create_person(tree["id"], "Ana", gender="female")
        founder_2 = self.create_person(tree["id"], "Luis", gender="male")
        self.assertEqual(self.set_founders(tree["id"], founder_1["id"], founder_2["id"]).status_code, 200)
        child = self.create_person(tree["id"], "Carlos", progenitor_ids=[founder_1["id"]])
        same_gender_parent = self.create_person(tree["id"], "Marta", gender="female", progenitor_ids=[founder_2["id"]])

        response = self.client.put(
            f"/trees/{tree['id']}/persons/{child['id']}",
            json={"progenitor_ids": [founder_1["id"], same_gender_parent["id"]]},
        )

        self.assertEqual(response.status_code, 400, response.text)
        self.assertIn("géneros distintos", response.json()["detail"])

    def test_rejects_two_calculable_progenitors_from_different_generations(self):
        tree = self.create_tree()
        founder_1 = self.create_person(tree["id"], "Ana", gender="female")
        founder_2 = self.create_person(tree["id"], "Luis", gender="male")
        self.assertEqual(self.set_founders(tree["id"], founder_1["id"], founder_2["id"]).status_code, 200)
        child = self.create_person(tree["id"], "Carlos", gender="male", progenitor_ids=[founder_1["id"], founder_2["id"]])

        response = self.client.post(
            f"/trees/{tree['id']}/persons",
            json={
                "name": "Sofia",
                "gender": "female",
                "birth_date": "2020-01-01",
                "progenitor_ids": [founder_1["id"], child["id"]],
            },
        )

        self.assertEqual(response.status_code, 400, response.text)
        self.assertIn("misma generación", response.json()["detail"])

    def test_allows_external_progenitor_without_calculable_generation(self):
        tree = self.create_tree()
        founder_1 = self.create_person(tree["id"], "Ana", gender="female")
        founder_2 = self.create_person(tree["id"], "Luis", gender="male")
        self.assertEqual(self.set_founders(tree["id"], founder_1["id"], founder_2["id"]).status_code, 200)
        child = self.create_person(tree["id"], "Carlos", gender="male", progenitor_ids=[founder_1["id"], founder_2["id"]])
        external_parent = self.create_person(tree["id"], "Sofia", gender="female", progenitor_ids=[])

        response = self.client.post(
            f"/trees/{tree['id']}/persons/{child['id']}/children",
            json={
                "child": {"name": "Nora", "gender": "female", "birth_date": "2020-01-01"},
                "second_parent_mode": "existing",
                "second_parent_existing_id": external_parent["id"],
            },
        )

        self.assertEqual(response.status_code, 201, response.text)
        self.assertEqual(response.json()["child"]["progenitor_ids"], [child["id"], external_parent["id"]])

    def test_rejects_cycle_when_replacing_progenitors(self):
        tree = self.create_tree()
        founder_1 = self.create_person(tree["id"], "Ana", gender="female")
        founder_2 = self.create_person(tree["id"], "Luis", gender="male")
        self.assertEqual(self.set_founders(tree["id"], founder_1["id"], founder_2["id"]).status_code, 200)
        child = self.create_person(tree["id"], "Carlos", progenitor_ids=[founder_1["id"], founder_2["id"]])
        grandchild = self.create_person(tree["id"], "Sofia", progenitor_ids=[child["id"]])

        response = self.client.put(
            f"/trees/{tree['id']}/persons/{child['id']}",
            json={"progenitor_ids": [grandchild["id"]]},
        )

        self.assertEqual(response.status_code, 400, response.text)
        self.assertIn("ciclo", response.json()["detail"])

    def test_allows_auxiliary_person_without_progenitors_after_founders(self):
        tree = self.create_tree()
        founder_1 = self.create_person(tree["id"], "Ana", gender="female")
        founder_2 = self.create_person(tree["id"], "Luis", gender="male")
        self.assertEqual(self.set_founders(tree["id"], founder_1["id"], founder_2["id"]).status_code, 200)

        auxiliary = self.create_person(tree["id"], "Pedro", gender="male", progenitor_ids=[])

        response = self.client.get(f"/trees/{tree['id']}/persons")
        self.assertEqual(response.status_code, 200, response.text)
        people_by_id = {person["id"]: person for person in response.json()}
        self.assertEqual(people_by_id[auxiliary["id"]]["progenitor_ids"], [])

    def test_create_child_endpoint_rolls_back_inline_second_parent_when_child_is_invalid(self):
        tree = self.create_tree()
        founder_1 = self.create_person(tree["id"], "Ana", gender="female")
        founder_2 = self.create_person(tree["id"], "Luis", gender="male")
        self.assertEqual(self.set_founders(tree["id"], founder_1["id"], founder_2["id"]).status_code, 200)

        response = self.client.post(
            f"/trees/{tree['id']}/persons/{founder_1['id']}/children",
            json={
                "child": {"name": "Carlos", "gender": "male", "birth_date": "2020-01-01"},
                "second_parent_mode": "create",
                "second_parent": {"name": "Marta", "gender": "female", "birth_date": "1980-01-01"},
            },
        )

        self.assertEqual(response.status_code, 400, response.text)
        people_response = self.client.get(f"/trees/{tree['id']}/persons")
        self.assertEqual(people_response.status_code, 200, people_response.text)
        self.assertEqual(
            sorted(person["name"] for person in people_response.json()),
            ["Ana", "Luis"],
        )

    def test_create_child_endpoint_supports_existing_second_parent(self):
        tree = self.create_tree()
        founder_1 = self.create_person(tree["id"], "Ana", gender="female")
        founder_2 = self.create_person(tree["id"], "Luis", gender="male")
        self.assertEqual(self.set_founders(tree["id"], founder_1["id"], founder_2["id"]).status_code, 200)
        child = self.create_person(tree["id"], "Carlos", gender="male", progenitor_ids=[founder_1["id"], founder_2["id"]])
        external_parent = self.create_person(tree["id"], "Sofia", gender="female", progenitor_ids=[])

        response = self.client.post(
            f"/trees/{tree['id']}/persons/{child['id']}/children",
            json={
                "child": {"name": "Nora", "gender": "female", "birth_date": "2020-01-01"},
                "second_parent_mode": "existing",
                "second_parent_existing_id": external_parent["id"],
            },
        )

        self.assertEqual(response.status_code, 201, response.text)
        self.assertEqual(response.json()["child"]["progenitor_ids"], [child["id"], external_parent["id"]])
        self.assertEqual(response.json()["second_parent"]["id"], external_parent["id"])

    def test_create_child_endpoint_supports_inline_second_parent(self):
        tree = self.create_tree()
        founder_1 = self.create_person(tree["id"], "Ana", gender="female")
        founder_2 = self.create_person(tree["id"], "Luis", gender="male")
        self.assertEqual(self.set_founders(tree["id"], founder_1["id"], founder_2["id"]).status_code, 200)
        child = self.create_person(tree["id"], "Carlos", gender="male", progenitor_ids=[founder_1["id"], founder_2["id"]])

        response = self.client.post(
            f"/trees/{tree['id']}/persons/{child['id']}/children",
            json={
                "child": {"name": "Nora", "gender": "female", "birth_date": "2020-01-01"},
                "second_parent_mode": "create",
                "second_parent": {"name": "Sofia", "gender": "female", "birth_date": "1980-01-01"},
            },
        )

        self.assertEqual(response.status_code, 201, response.text)
        self.assertEqual(response.json()["second_parent"]["name"], "Sofia")
        self.assertEqual(
            response.json()["child"]["progenitor_ids"],
            [child["id"], response.json()["second_parent"]["id"]],
        )

    def test_rejects_invalid_gender(self):
        tree = self.create_tree()

        response = self.client.post(
            f"/trees/{tree['id']}/persons",
            json={"name": "Alex", "gender": "other", "birth_date": "1980-01-01"},
        )

        self.assertEqual(response.status_code, 422, response.text)

    def test_create_person_requires_birth_date(self):
        tree = self.create_tree()

        response = self.client.post(
            f"/trees/{tree['id']}/persons",
            json={"name": "Ana", "gender": "female"},
        )

        self.assertEqual(response.status_code, 422, response.text)
        self.assertIn("fecha de nacimiento", response.json()["detail"])

    def test_create_person_rejects_future_birth_date(self):
        tree = self.create_tree()

        response = self.client.post(
            f"/trees/{tree['id']}/persons",
            json={"name": "Ana", "gender": "female", "birth_date": "2999-01-01"},
        )

        self.assertEqual(response.status_code, 422, response.text)
        self.assertIn("futuro", response.json()["detail"])

    def test_admin_photo_upload_commit_replace_and_remove(self):
        tree = self.create_tree()
        person = self.create_person(tree["id"], "Ana", gender="female")

        with patch(
            "app.routes.persons.create_presigned_photo_upload_url",
            return_value={
                "upload_url": "https://upload.example.test/signed",
                "photo_url": "https://media.example.test/trees/1/persons/1/photos/a.jpg",
                "content_type": "image/jpeg",
                "max_file_size": 1048576,
                "upload_headers": {
                    "Content-Type": "image/jpeg",
                    "x-amz-content-sha256": "UNSIGNED-PAYLOAD",
                },
            },
        ):
            upload_response = self.client.post(
                f"/trees/{tree['id']}/persons/{person['id']}/photo-upload",
                json={"content_type": "image/jpeg", "file_size": 500000},
            )

        self.assertEqual(upload_response.status_code, 200, upload_response.text)
        self.assertEqual(upload_response.json()["photo_url"], "https://media.example.test/trees/1/persons/1/photos/a.jpg")

        with patch("app.routes.persons.validate_committed_photo_url"), patch("app.routes.persons.delete_photo_by_url") as delete_mock:
            commit_response = self.client.put(
                f"/trees/{tree['id']}/persons/{person['id']}/photo",
                json={"photo_url": "https://media.example.test/trees/1/persons/1/photos/a.jpg"},
            )
            replace_response = self.client.put(
                f"/trees/{tree['id']}/persons/{person['id']}/photo",
                json={"photo_url": "https://media.example.test/trees/1/persons/1/photos/b.jpg"},
            )
            remove_response = self.client.delete(f"/trees/{tree['id']}/persons/{person['id']}/photo")

        self.assertEqual(commit_response.status_code, 200, commit_response.text)
        self.assertEqual(replace_response.json()["photo_url"], "https://media.example.test/trees/1/persons/1/photos/b.jpg")
        self.assertEqual(remove_response.json()["photo_url"], None)
        delete_mock.assert_any_call("https://media.example.test/trees/1/persons/1/photos/a.jpg")
        delete_mock.assert_any_call("https://media.example.test/trees/1/persons/1/photos/b.jpg")


if __name__ == "__main__":
    unittest.main()
