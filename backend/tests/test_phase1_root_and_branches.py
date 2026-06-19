import unittest
from types import SimpleNamespace
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from database import Base
from main import app
from app.models.user import User
from app.models.tree import Tree
from app.utils.auth import get_current_user
from database import get_db


class Phase1RootAndBranchesTests(unittest.TestCase):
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

    def create_person(self, tree_id, name, parent_id=None, children_ids=None, gender=None):
        payload = {
            "name": name,
            "gender": gender,
            "parent_id": parent_id,
            "children_ids": children_ids or [],
        }
        return self.client.post(f"/trees/{tree_id}/persons", json=payload)

    def update_person(self, tree_id, person_id, **payload):
        return self.client.put(f"/trees/{tree_id}/persons/{person_id}", json=payload)

    def set_root(self, tree_id, root_person_id):
        return self.client.put(f"/trees/{tree_id}/root", json={"root_person_id": root_person_id})

    def get_branches(self, tree_id):
        return self.client.get(f"/trees/{tree_id}/branches")

    def export_tree_as_text(self, tree_id):
        return self.client.get(f"/trees/{tree_id}/export.txt")

    def test_define_root_and_list_main_branches(self):
        tree = self.create_tree()
        tree_id = tree["id"]

        root = self.create_person(tree_id, "Abuela")
        child_a = self.create_person(tree_id, "Hijo A", parent_id=root.json()["id"])
        child_b = self.create_person(tree_id, "Hijo B", parent_id=root.json()["id"])
        grandchild = self.create_person(tree_id, "Nieto", parent_id=child_a.json()["id"])

        self.assertEqual(child_a.status_code, 201, child_a.text)
        self.assertEqual(child_b.status_code, 201, child_b.text)
        self.assertEqual(grandchild.status_code, 201, grandchild.text)

        root_response = self.set_root(tree_id, root.json()["id"])
        self.assertEqual(root_response.status_code, 200, root_response.text)
        self.assertEqual(root_response.json()["root_person_id"], root.json()["id"])

        branches = self.get_branches(tree_id)
        self.assertEqual(branches.status_code, 200, branches.text)
        self.assertEqual(
            branches.json(),
            [
                {"person_id": child_a.json()["id"], "name": "Hijo A", "descendants_count": 1, "branch_link": None},
                {"person_id": child_b.json()["id"], "name": "Hijo B", "descendants_count": 0, "branch_link": None},
            ],
        )

    def test_reject_root_when_people_exist_outside_subtree(self):
        tree = self.create_tree()
        tree_id = tree["id"]

        candidate_root = self.create_person(tree_id, "Candidata")
        detached = self.create_person(tree_id, "Suelto")

        self.assertEqual(candidate_root.status_code, 201, candidate_root.text)
        self.assertEqual(detached.status_code, 201, detached.text)

        response = self.set_root(tree_id, candidate_root.json()["id"])
        self.assertEqual(response.status_code, 400, response.text)
        self.assertIn("fuera de su subárbol", response.json()["detail"])

    def test_reject_orphan_creation_after_root_is_defined(self):
        tree = self.create_tree()
        tree_id = tree["id"]

        root = self.create_person(tree_id, "Raíz")
        self.assertEqual(root.status_code, 201, root.text)
        self.assertEqual(self.set_root(tree_id, root.json()["id"]).status_code, 200)

        response = self.create_person(tree_id, "Nodo Suelto")
        self.assertEqual(response.status_code, 400, response.text)
        self.assertIn("toda nueva persona debe crearse dentro de esa rama", response.json()["detail"])

    def test_reject_edit_that_moves_person_outside_root_subtree(self):
        tree = self.create_tree()
        tree_id = tree["id"]

        root = self.create_person(tree_id, "Raíz")
        child = self.create_person(tree_id, "Hijo", parent_id=root.json()["id"])
        self.assertEqual(self.set_root(tree_id, root.json()["id"]).status_code, 200)

        response = self.update_person(tree_id, child.json()["id"], parent_id=0)
        self.assertEqual(response.status_code, 400, response.text)
        self.assertIn("fuera de la raíz del árbol", response.json()["detail"])

    def test_reject_deleting_root_person(self):
        tree = self.create_tree()
        tree_id = tree["id"]

        root = self.create_person(tree_id, "Raíz")
        self.assertEqual(self.set_root(tree_id, root.json()["id"]).status_code, 200)

        response = self.client.delete(f"/trees/{tree_id}/persons/{root.json()['id']}")
        self.assertEqual(response.status_code, 400, response.text)
        self.assertIn("persona raíz", response.json()["detail"])

    def test_large_chain_and_branch_counts_stay_consistent(self):
        tree = self.create_tree("Large Tree")
        tree_id = tree["id"]

        root = self.create_person(tree_id, "Ancestro")
        self.assertEqual(root.status_code, 201, root.text)
        root_id = root.json()["id"]

        previous_id = root_id
        created_ids = []
        for index in range(1, 9):
            response = self.create_person(tree_id, f"Desc {index}", parent_id=previous_id)
            self.assertEqual(response.status_code, 201, response.text)
            previous_id = response.json()["id"]
            created_ids.append(previous_id)

        sibling = self.create_person(tree_id, "Rama Corta", parent_id=root_id)
        self.assertEqual(sibling.status_code, 201, sibling.text)

        root_response = self.set_root(tree_id, root_id)
        self.assertEqual(root_response.status_code, 200, root_response.text)

        branches = self.get_branches(tree_id)
        self.assertEqual(branches.status_code, 200, branches.text)
        self.assertEqual(
            branches.json(),
            [
                {"person_id": created_ids[0], "name": "Desc 1", "descendants_count": 7, "branch_link": None},
                {"person_id": sibling.json()["id"], "name": "Rama Corta", "descendants_count": 0, "branch_link": None},
            ],
        )

    def test_export_tree_as_text_uses_root_hierarchy(self):
        tree = self.create_tree("Árbol Exportable")
        tree_id = tree["id"]

        root = self.create_person(tree_id, "Abuela")
        child_b = self.create_person(tree_id, "Beto", parent_id=root.json()["id"])
        child_a = self.create_person(tree_id, "Ana", parent_id=root.json()["id"])
        grandchild = self.create_person(tree_id, "Clara", parent_id=child_a.json()["id"])

        self.assertEqual(self.set_root(tree_id, root.json()["id"]).status_code, 200)

        response = self.export_tree_as_text(tree_id)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(
            response.text.strip(),
            "Abuela\n- Ana\n  - Clara\n- Beto",
        )
        self.assertIn('attachment; filename="Arbol_Exportable.txt"', response.headers["content-disposition"])

    def test_export_tree_requires_root(self):
        tree = self.create_tree()
        tree_id = tree["id"]

        self.assertEqual(self.create_person(tree_id, "Sin Raíz").status_code, 201)

        response = self.export_tree_as_text(tree_id)
        self.assertEqual(response.status_code, 400, response.text)
        self.assertIn("Define una raíz", response.json()["detail"])


if __name__ == "__main__":
    unittest.main()
