import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
import sys

from fastapi import HTTPException, status
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.models.branch_link import BranchLink
from app.models.person import Person
from app.models.relationship import Relationship
from app.models.user import User
from app.utils.auth import get_current_user
from database import Base, get_db
from main import app


class Phase3BranchDraftsTests(unittest.TestCase):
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

    def create_tree(self, name="Tree Test"):
        response = self.client.post("/trees", json={"name": name})
        self.assertEqual(response.status_code, 201, response.text)
        return response.json()

    def create_person(self, tree_id, name, parent_id=None, children_ids=None, gender="male", birth_date="1980-01-01"):
        payload = {
            "name": name,
            "gender": gender,
            "birth_date": birth_date,
            "parent_id": parent_id,
            "children_ids": children_ids or [],
        }
        response = self.client.post(f"/trees/{tree_id}/persons", json=payload)
        self.assertEqual(response.status_code, 201, response.text)
        return response.json()

    def set_root(self, tree_id, root_person_id):
        response = self.client.put(f"/trees/{tree_id}/root", json={"root_person_id": root_person_id})
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def create_branch_link(self):
        tree = self.create_tree()
        root = self.create_person(tree["id"], "Abuela")
        child = self.create_person(tree["id"], "Hijo", parent_id=root["id"])
        self.set_root(tree["id"], root["id"])
        response = self.client.post(f"/trees/{tree['id']}/branches/{child['id']}/link")
        self.assertEqual(response.status_code, 200, response.text)
        return tree, root, child, response.json()

    def test_get_branch_includes_empty_draft(self):
        _, _, child, branch = self.create_branch_link()

        response = self.client.get(f"/branches/{branch['token']}")
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(
            response.json(),
            {
                "token": branch["token"],
                "status": "draft",
                "tree_name": "Familia Tree Test",
                "root_person": {
                    "id": child["id"],
                    "name": "Hijo",
                    "gender": "male",
                    "birth_date": "1980-01-01",
                    "photo_url": None,
                },
                "draft": {"persons": [], "relationships": []},
            },
        )

    def test_save_branch_draft_replaces_previous_payload(self):
        _, _, _, branch = self.create_branch_link()

        first_payload = {
            "persons": [
                {"local_key": "a", "name": "Ana", "gender": "female", "birth_date": "2010-01-01"},
            ],
            "relationships": [
                {"parent_key": None, "child_key": "a"},
            ],
        }
        second_payload = {
            "persons": [
                {"local_key": "b", "name": "Luis", "gender": "male"},
            ],
            "relationships": [
                {"parent_key": None, "child_key": "b"},
            ],
        }

        first_response = self.client.put(f"/branches/{branch['token']}/draft", json=first_payload)
        self.assertEqual(first_response.status_code, 200, first_response.text)
        self.assertEqual(
            first_response.json()["draft"],
            {
                "persons": [
                    {"local_key": "a", "name": "Ana", "gender": "female", "birth_date": "2010-01-01", "photo_url": None, "photo_unavailable": False},
                ],
                "relationships": first_payload["relationships"],
            },
        )

        second_response = self.client.put(f"/branches/{branch['token']}/draft", json=second_payload)
        self.assertEqual(second_response.status_code, 200, second_response.text)
        self.assertEqual(
            second_response.json()["draft"],
            {
                "persons": [
                    {"local_key": "b", "name": "Luis", "gender": "male", "birth_date": None, "photo_url": None, "photo_unavailable": False},
                ],
                "relationships": second_payload["relationships"],
            },
        )

        preview_response = self.client.get(f"/branches/{branch['token']}/preview")
        self.assertEqual(preview_response.status_code, 200, preview_response.text)
        self.assertEqual(
            preview_response.json()["root"],
            {
                "local_key": None,
                "name": "Hijo",
                "children": [
                    {
                        "local_key": "b",
                        "name": "Luis",
                        "children": [],
                    }
                ],
            },
        )

    def test_allow_duplicate_names_under_same_parent_with_preview_warning(self):
        _, _, _, branch = self.create_branch_link()
        payload = {
            "persons": [
                {"local_key": "a", "name": "Ana", "gender": "female", "birth_date": "2010-01-01"},
                {"local_key": "b", "name": "  ana  ", "gender": "female"},
            ],
            "relationships": [
                {"parent_key": None, "child_key": "a"},
                {"parent_key": None, "child_key": "b"},
            ],
        }

        response = self.client.put(f"/branches/{branch['token']}/draft", json=payload)
        self.assertEqual(response.status_code, 200, response.text)
        expected_payload = {
            "persons": [
                {"local_key": "a", "name": "Ana", "gender": "female", "birth_date": "2010-01-01", "photo_url": None, "photo_unavailable": False},
                {"local_key": "b", "name": "ana", "gender": "female", "birth_date": None, "photo_url": None, "photo_unavailable": False},
            ],
            "relationships": payload["relationships"],
        }
        self.assertEqual(response.json()["draft"], expected_payload)

        preview_response = self.client.get(f"/branches/{branch['token']}/preview")
        self.assertEqual(preview_response.status_code, 200, preview_response.text)
        self.assertEqual(
            preview_response.json()["warnings"],
            ["Nombre duplicado bajo el mismo padre: ana"],
        )

    def test_save_branch_draft_allows_pending_gender_but_publish_rejects_it(self):
        _, _, _, branch = self.create_branch_link()
        payload = {
            "persons": [
                {"local_key": "a", "name": "Ana"},
            ],
            "relationships": [
                {"parent_key": None, "child_key": "a"},
            ],
        }

        save_response = self.client.put(f"/branches/{branch['token']}/draft", json=payload)
        self.assertEqual(save_response.status_code, 200, save_response.text)
        self.assertEqual(save_response.json()["draft"]["persons"][0]["gender"], None)

        publish_response = self.client.post(f"/branches/{branch['token']}/publish")
        self.assertEqual(publish_response.status_code, 422, publish_response.text)
        self.assertIn("género", publish_response.json()["detail"])

    def test_save_branch_draft_does_not_revalidate_existing_photo_urls(self):
        _, _, _, branch = self.create_branch_link()
        payload = {
            "persons": [
                {
                    "local_key": "a",
                    "name": "Ana",
                    "gender": "female",
                    "birth_date": "2010-01-01",
                    "photo_url": "https://previous-storage.example.test/branches/1/draft-persons/a/photos/a.jpg",
                },
            ],
            "relationships": [
                {"parent_key": None, "child_key": "a"},
            ],
        }

        with patch(
            "app.routes.branches.validate_committed_photo_url",
            side_effect=HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="La URL de foto no pertenece al storage configurado",
            ),
        ) as validate_mock:
            save_response = self.client.put(f"/branches/{branch['token']}/draft", json=payload)

        self.assertEqual(save_response.status_code, 200, save_response.text)
        self.assertEqual(
            save_response.json()["draft"]["persons"][0]["photo_url"],
            "https://previous-storage.example.test/branches/1/draft-persons/a/photos/a.jpg",
        )
        validate_mock.assert_not_called()

    def test_reject_two_progenitors_with_same_gender_when_one_is_branch_root(self):
        _, _, _, branch = self.create_branch_link()
        payload = {
            "persons": [
                {"local_key": "parent-2", "name": "Pedro", "gender": "male"},
                {"local_key": "child", "name": "Ana", "gender": "female"},
            ],
            "relationships": [
                {"parent_key": None, "child_key": "parent-2"},
                {"parent_key": None, "child_key": "child"},
                {"parent_key": "parent-2", "child_key": "child"},
            ],
        }

        response = self.client.put(f"/branches/{branch['token']}/draft", json=payload)
        self.assertEqual(response.status_code, 422, response.text)
        self.assertIn("géneros distintos", response.json()["detail"])

    def test_allow_read_and_block_write_for_published_branch(self):
        _, _, child, branch = self.create_branch_link()
        with self.SessionLocal() as db:
            branch_link = db.query(BranchLink).filter(BranchLink.id == branch["id"]).first()
            branch_link.status = "published"
            db.commit()

        get_response = self.client.get(f"/branches/{branch['token']}")
        self.assertEqual(get_response.status_code, 200, get_response.text)
        self.assertEqual(get_response.json()["root_person"]["id"], child["id"])

        put_response = self.client.put(
            f"/branches/{branch['token']}/draft",
            json={"persons": [], "relationships": []},
        )
        self.assertEqual(put_response.status_code, 409, put_response.text)
        self.assertIn("ya no permite cambios", put_response.json()["detail"])

    def test_branch_draft_photo_upload_commit_remove_and_publish(self):
        _, _, _, branch = self.create_branch_link()
        payload = {
            "persons": [
                {"local_key": "a", "name": "Ana", "gender": "female", "birth_date": "2010-01-01"},
            ],
            "relationships": [{"parent_key": None, "child_key": "a"}],
        }
        save_response = self.client.put(f"/branches/{branch['token']}/draft", json=payload)
        self.assertEqual(save_response.status_code, 200, save_response.text)

        with patch(
            "app.routes.branches.create_presigned_photo_upload_url",
            return_value={
                "upload_url": "https://upload.example.test/signed",
                "photo_url": "https://media.example.test/branches/1/draft-persons/a/photos/a.jpg",
                "content_type": "image/jpeg",
                "max_file_size": 1048576,
                "upload_headers": {
                    "Content-Type": "image/jpeg",
                    "x-amz-content-sha256": "UNSIGNED-PAYLOAD",
                },
            },
        ):
            upload_response = self.client.post(
                f"/branches/{branch['token']}/draft-persons/a/photo-upload",
                json={"content_type": "image/jpeg", "file_size": 500000},
            )

        self.assertEqual(upload_response.status_code, 200, upload_response.text)
        self.assertEqual(upload_response.json()["photo_url"], "https://media.example.test/branches/1/draft-persons/a/photos/a.jpg")

        with patch("app.routes.branches.validate_committed_photo_url"), patch("app.routes.branches.delete_photo_by_url") as delete_mock:
            commit_response = self.client.put(
                f"/branches/{branch['token']}/draft-persons/a/photo",
                json={"photo_url": "https://media.example.test/branches/1/draft-persons/a/photos/a.jpg"},
            )
            remove_response = self.client.delete(f"/branches/{branch['token']}/draft-persons/a/photo")
            second_commit_response = self.client.put(
                f"/branches/{branch['token']}/draft-persons/a/photo",
                json={"photo_url": "https://media.example.test/branches/1/draft-persons/a/photos/b.jpg"},
            )

        self.assertEqual(commit_response.status_code, 200, commit_response.text)
        self.assertEqual(remove_response.json()["photo_url"], None)
        self.assertEqual(second_commit_response.json()["photo_url"], "https://media.example.test/branches/1/draft-persons/a/photos/b.jpg")
        delete_mock.assert_any_call("https://media.example.test/branches/1/draft-persons/a/photos/a.jpg")

        with (
            patch("app.routes.branches.validate_committed_photo_url"),
            patch(
                "app.routes.branches.copy_photo_to_person_url",
                return_value="https://media.example.test/trees/1/persons/3/photos/final.jpg",
            ) as copy_mock,
        ):
            publish_response = self.client.post(f"/branches/{branch['token']}/publish")
        self.assertEqual(publish_response.status_code, 200, publish_response.text)
        copy_mock.assert_called_once_with(
            "https://media.example.test/branches/1/draft-persons/a/photos/b.jpg",
            1,
            3,
        )
        with self.SessionLocal() as db:
            published_person = db.query(Person).filter(Person.name == "Ana").one()
            branch_link = db.query(BranchLink).filter(BranchLink.id == branch["id"]).one()
            draft_person = branch_link.draft_persons[0]
            self.assertEqual(published_person.photo_url, "https://media.example.test/trees/1/persons/3/photos/final.jpg")
            self.assertEqual(draft_person.photo_url, "https://media.example.test/trees/1/persons/3/photos/final.jpg")

        blocked_response = self.client.post(
            f"/branches/{branch['token']}/draft-persons/a/photo-upload",
            json={"content_type": "image/jpeg", "file_size": 500000},
        )
        self.assertEqual(blocked_response.status_code, 409, blocked_response.text)

    def test_publish_branch_revalidates_photo_urls(self):
        _, _, _, branch = self.create_branch_link()
        payload = {
            "persons": [
                {
                    "local_key": "a",
                    "name": "Ana",
                    "gender": "female",
                    "birth_date": "2010-01-01",
                    "photo_url": "https://media.example.test/branches/1/draft-persons/a/photos/a.jpg",
                },
            ],
            "relationships": [{"parent_key": None, "child_key": "a"}],
        }
        with patch("app.routes.branches.validate_committed_photo_url"):
            save_response = self.client.put(f"/branches/{branch['token']}/draft", json=payload)
        self.assertEqual(save_response.status_code, 200, save_response.text)

        with patch(
            "app.routes.branches.validate_committed_photo_url",
            side_effect=HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="La URL de foto no pertenece al storage configurado",
            ),
        ):
            publish_response = self.client.post(f"/branches/{branch['token']}/publish")

        self.assertEqual(publish_response.status_code, 422, publish_response.text)
        self.assertIn("storage configurado", publish_response.json()["detail"])

    def test_publish_branch_creates_final_persons_and_relationships(self):
        tree, _, child, branch = self.create_branch_link()
        payload = {
            "persons": [
                {"local_key": "a", "name": "Ana", "gender": "female", "birth_date": "2010-01-01", "photo_unavailable": True},
                {"local_key": "b", "name": "Luis", "gender": "male", "birth_date": "2020-01-01", "photo_unavailable": True},
            ],
            "relationships": [
                {"parent_key": None, "child_key": "a"},
                {"parent_key": "a", "child_key": "b"},
            ],
        }

        save_response = self.client.put(f"/branches/{branch['token']}/draft", json=payload)
        self.assertEqual(save_response.status_code, 200, save_response.text)

        publish_response = self.client.post(f"/branches/{branch['token']}/publish")
        self.assertEqual(publish_response.status_code, 200, publish_response.text)
        self.assertEqual(publish_response.json()["status"], "published")
        self.assertEqual(
            publish_response.json()["draft"],
            {
                "persons": [
                    {"local_key": "a", "name": "Ana", "gender": "female", "birth_date": "2010-01-01", "photo_url": None, "photo_unavailable": True},
                    {"local_key": "b", "name": "Luis", "gender": "male", "birth_date": "2020-01-01", "photo_url": None, "photo_unavailable": True},
                ],
                "relationships": payload["relationships"],
            },
        )

        with self.SessionLocal() as db:
            branch_link = db.query(BranchLink).filter(BranchLink.id == branch["id"]).first()
            self.assertEqual(branch_link.status, "published")
            self.assertIsNotNone(branch_link.published_at)

            persons = db.query(Person).filter(Person.tree_id == tree["id"]).all()
            self.assertEqual(sorted(person.name for person in persons), ["Abuela", "Ana", "Hijo", "Luis"])

            relationships = db.query(Relationship).filter(Relationship.tree_id == tree["id"]).all()
            pairs = sorted((relationship.parent.name, relationship.child.name) for relationship in relationships)
            self.assertEqual(pairs, [("Abuela", "Hijo"), ("Ana", "Luis"), ("Hijo", "Ana")])

    def test_reject_publish_for_empty_branch(self):
        _, _, _, branch = self.create_branch_link()

        publish_response = self.client.post(f"/branches/{branch['token']}/publish")
        self.assertEqual(publish_response.status_code, 422, publish_response.text)
        self.assertIn("al menos un descendiente", publish_response.json()["detail"])

    def test_save_branch_draft_allows_missing_birth_date_but_publish_rejects_it(self):
        _, _, _, branch = self.create_branch_link()
        payload = {
            "persons": [
                {"local_key": "a", "name": "Ana", "gender": "female"},
            ],
            "relationships": [
                {"parent_key": None, "child_key": "a"},
            ],
        }

        save_response = self.client.put(f"/branches/{branch['token']}/draft", json=payload)
        self.assertEqual(save_response.status_code, 200, save_response.text)

        publish_response = self.client.post(f"/branches/{branch['token']}/publish")
        self.assertEqual(publish_response.status_code, 422, publish_response.text)
        self.assertIn("fecha de nacimiento", publish_response.json()["detail"])

    def test_publish_requires_photo_or_unavailable_marker(self):
        _, _, _, branch = self.create_branch_link()
        payload = {
            "persons": [
                {"local_key": "a", "name": "Ana", "gender": "female", "birth_date": "2010-01-01"},
            ],
            "relationships": [
                {"parent_key": None, "child_key": "a"},
            ],
        }

        save_response = self.client.put(f"/branches/{branch['token']}/draft", json=payload)
        self.assertEqual(save_response.status_code, 200, save_response.text)

        publish_response = self.client.post(f"/branches/{branch['token']}/publish")
        self.assertEqual(publish_response.status_code, 422, publish_response.text)
        self.assertIn("foto", publish_response.json()["detail"])

    def test_reject_publish_when_branch_root_already_has_real_children(self):
        tree, _, child, branch = self.create_branch_link()
        payload = {
            "persons": [
                {"local_key": "a", "name": "Ana", "gender": "female", "birth_date": "2010-01-01", "photo_unavailable": True},
            ],
            "relationships": [
                {"parent_key": None, "child_key": "a"},
            ],
        }
        save_response = self.client.put(f"/branches/{branch['token']}/draft", json=payload)
        self.assertEqual(save_response.status_code, 200, save_response.text)

        self.create_person(tree["id"], "Pedro", parent_id=child["id"])

        publish_response = self.client.post(f"/branches/{branch['token']}/publish")
        self.assertEqual(publish_response.status_code, 409, publish_response.text)
        self.assertIn("ya existen descendientes en el árbol final", publish_response.json()["detail"])


if __name__ == "__main__":
    unittest.main()
