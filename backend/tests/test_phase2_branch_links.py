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
from app.models.user import User
from app.utils.auth import get_current_user
from database import Base, get_db
from main import app


class Phase2BranchLinksTests(unittest.TestCase):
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

    def create_person(self, tree_id, name, parent_id=None, children_ids=None, gender="male"):
        payload = {
            "name": name,
            "gender": gender,
            "birth_date": "1980-01-01",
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

    def test_generate_and_regenerate_branch_link_for_direct_child(self):
        tree = self.create_tree()
        root = self.create_person(tree["id"], "Abuela")
        child = self.create_person(tree["id"], "Hijo", parent_id=root["id"])
        self.set_root(tree["id"], root["id"])

        first_response = self.client.post(f"/trees/{tree['id']}/branches/{child['id']}/link")
        self.assertEqual(first_response.status_code, 200, first_response.text)
        first_payload = first_response.json()
        self.assertEqual(first_payload["root_person_id"], child["id"])
        self.assertEqual(first_payload["root_person_name"], "Hijo")
        self.assertEqual(first_payload["status"], "draft")

        second_response = self.client.post(f"/trees/{tree['id']}/branches/{child['id']}/link")
        self.assertEqual(second_response.status_code, 200, second_response.text)
        second_payload = second_response.json()

        self.assertEqual(second_payload["id"], first_payload["id"])
        self.assertNotEqual(second_payload["token"], first_payload["token"])

        with self.SessionLocal() as db:
            self.assertEqual(db.query(BranchLink).count(), 1)

        old_token_response = self.client.get(f"/branches/{first_payload['token']}")
        self.assertEqual(old_token_response.status_code, 404, old_token_response.text)

        public_response = self.client.get(f"/branches/{second_payload['token']}")
        self.assertEqual(public_response.status_code, 200, public_response.text)
        self.assertEqual(
            public_response.json(),
            {
                "token": second_payload["token"],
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

    def test_regenerate_published_branch_keeps_published_status(self):
        tree = self.create_tree()
        root = self.create_person(tree["id"], "Abuela")
        child = self.create_person(tree["id"], "Hijo", parent_id=root["id"])
        self.set_root(tree["id"], root["id"])

        create_response = self.client.post(f"/trees/{tree['id']}/branches/{child['id']}/link")
        branch = create_response.json()
        with self.SessionLocal() as db:
            branch_link = db.query(BranchLink).filter(BranchLink.id == branch["id"]).first()
            branch_link.status = "published"
            db.commit()

        regenerate_response = self.client.post(f"/trees/{tree['id']}/branches/{child['id']}/link")
        self.assertEqual(regenerate_response.status_code, 200, regenerate_response.text)
        self.assertEqual(regenerate_response.json()["status"], "published")

    def test_lock_unlock_and_reject_regeneration_for_locked_branch(self):
        tree = self.create_tree()
        root = self.create_person(tree["id"], "Abuela")
        child = self.create_person(tree["id"], "Hijo", parent_id=root["id"])
        self.set_root(tree["id"], root["id"])

        create_response = self.client.post(f"/trees/{tree['id']}/branches/{child['id']}/link")
        branch = create_response.json()
        with self.SessionLocal() as db:
            branch_link = db.query(BranchLink).filter(BranchLink.id == branch["id"]).first()
            branch_link.status = "published"
            db.commit()

        lock_response = self.client.post(f"/trees/{tree['id']}/branches/{child['id']}/lock")
        self.assertEqual(lock_response.status_code, 200, lock_response.text)
        self.assertEqual(lock_response.json()["status"], "locked")
        self.assertIsNotNone(lock_response.json()["locked_at"])

        regenerate_response = self.client.post(f"/trees/{tree['id']}/branches/{child['id']}/link")
        self.assertEqual(regenerate_response.status_code, 409, regenerate_response.text)
        self.assertIn("rama bloqueada", regenerate_response.json()["detail"])

        unlock_response = self.client.post(f"/trees/{tree['id']}/branches/{child['id']}/unlock")
        self.assertEqual(unlock_response.status_code, 200, unlock_response.text)
        self.assertEqual(unlock_response.json()["status"], "published")
        self.assertIsNone(unlock_response.json()["locked_at"])

    def test_reject_link_generation_for_non_direct_child(self):
        tree = self.create_tree()
        root = self.create_person(tree["id"], "Abuela")
        child = self.create_person(tree["id"], "Hijo", parent_id=root["id"])
        grandchild = self.create_person(tree["id"], "Nieto", parent_id=child["id"])
        self.set_root(tree["id"], root["id"])

        response = self.client.post(f"/trees/{tree['id']}/branches/{grandchild['id']}/link")
        self.assertEqual(response.status_code, 400, response.text)
        self.assertIn("hijos directos de la raíz", response.json()["detail"])

    def test_branch_listing_includes_link_metadata(self):
        tree = self.create_tree()
        root = self.create_person(tree["id"], "Abuela")
        child = self.create_person(tree["id"], "Hijo", parent_id=root["id"])
        self.set_root(tree["id"], root["id"])

        link_response = self.client.post(f"/trees/{tree['id']}/branches/{child['id']}/link")
        self.assertEqual(link_response.status_code, 200, link_response.text)
        payload = link_response.json()

        branches_response = self.client.get(f"/trees/{tree['id']}/branches")
        self.assertEqual(branches_response.status_code, 200, branches_response.text)
        self.assertEqual(
            branches_response.json(),
            [
                {
                    "person_id": child["id"],
                    "name": "Hijo",
                    "descendants_total": 0,
                    "branch_link": {
                        "id": payload["id"],
                        "token": payload["token"],
                        "status": "draft",
                        "published_at": None,
                        "locked_at": None,
                    },
                }
            ],
        )


if __name__ == "__main__":
    unittest.main()
