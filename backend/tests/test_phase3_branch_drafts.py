import unittest
from pathlib import Path
from types import SimpleNamespace
import sys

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
                "tree_name": "Tree Test",
                "root_person": {
                    "id": child["id"],
                    "name": "Hijo",
                    "gender": "male",
                    "birth_date": "1980-01-01",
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
                    {"local_key": "a", "name": "Ana", "gender": "female", "birth_date": "2010-01-01"},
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
                    {"local_key": "b", "name": "Luis", "gender": "male", "birth_date": None},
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
                {"local_key": "a", "name": "Ana", "gender": "female", "birth_date": "2010-01-01"},
                {"local_key": "b", "name": "ana", "gender": "female", "birth_date": None},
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

    def test_publish_branch_creates_final_persons_and_relationships(self):
        tree, _, child, branch = self.create_branch_link()
        payload = {
            "persons": [
                {"local_key": "a", "name": "Ana", "gender": "female", "birth_date": "2010-01-01"},
                {"local_key": "b", "name": "Luis", "gender": "male", "birth_date": "2020-01-01"},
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
        self.assertEqual(publish_response.json()["draft"], payload)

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

    def test_reject_publish_when_branch_root_already_has_real_children(self):
        tree, _, child, branch = self.create_branch_link()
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

        self.create_person(tree["id"], "Pedro", parent_id=child["id"])

        publish_response = self.client.post(f"/branches/{branch['token']}/publish")
        self.assertEqual(publish_response.status_code, 409, publish_response.text)
        self.assertIn("ya existen descendientes en el árbol final", publish_response.json()["detail"])


if __name__ == "__main__":
    unittest.main()
