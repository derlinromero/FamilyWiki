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

    def create_person(self, tree_id, name, progenitor_ids=None, parent_id=None, children_ids=None, gender="male"):
        payload = {
            "name": name,
            "gender": gender,
            "birth_date": "1980-01-01",
            "children_ids": children_ids or [],
        }
        if progenitor_ids is not None:
            payload["progenitor_ids"] = progenitor_ids
        else:
            payload["parent_id"] = parent_id
        return self.client.post(f"/trees/{tree_id}/persons", json=payload)

    def update_person(self, tree_id, person_id, **payload):
        return self.client.put(f"/trees/{tree_id}/persons/{person_id}", json=payload)

    def set_root(self, tree_id, root_person_id):
        return self.client.put(f"/trees/{tree_id}/root", json={"root_person_id": root_person_id})

    def set_founders(self, tree_id, founder_person_1_id=None, founder_person_2_id=None):
        return self.client.put(
            f"/trees/{tree_id}/founders",
            json={
                "founder_person_1_id": founder_person_1_id,
                "founder_person_2_id": founder_person_2_id,
            },
        )

    def get_branches(self, tree_id):
        return self.client.get(f"/trees/{tree_id}/branches")

    def export_tree_as_text(self, tree_id):
        return self.client.get(f"/trees/{tree_id}/export.txt")

    def test_define_founder_and_list_main_branches(self):
        tree = self.create_tree()
        tree_id = tree["id"]

        founder = self.create_person(tree_id, "Abuela")
        founder_response = self.set_founders(tree_id, founder.json()["id"])
        self.assertEqual(founder_response.status_code, 200, founder_response.text)
        self.assertEqual(founder_response.json()["founder_person_1_id"], founder.json()["id"])

        child_a = self.create_person(tree_id, "Hijo A", progenitor_ids=[founder.json()["id"]])
        child_b = self.create_person(tree_id, "Hijo B", progenitor_ids=[founder.json()["id"]])
        grandchild = self.create_person(tree_id, "Nieto", progenitor_ids=[child_a.json()["id"]])

        self.assertEqual(child_a.status_code, 201, child_a.text)
        self.assertEqual(child_b.status_code, 201, child_b.text)
        self.assertEqual(grandchild.status_code, 201, grandchild.text)

        branches = self.get_branches(tree_id)
        self.assertEqual(branches.status_code, 200, branches.text)
        self.assertEqual(
            branches.json(),
            [
                {"person_id": child_a.json()["id"], "name": "Hijo A", "descendants_total": 1, "branch_link": None},
                {"person_id": child_b.json()["id"], "name": "Hijo B", "descendants_total": 0, "branch_link": None},
            ],
        )

    def test_reject_founder_when_candidate_has_progenitors(self):
        tree = self.create_tree()
        tree_id = tree["id"]

        founder = self.create_person(tree_id, "Fundadora")
        self.assertEqual(self.set_founders(tree_id, founder.json()["id"]).status_code, 200)
        child = self.create_person(tree_id, "Hija", progenitor_ids=[founder.json()["id"]])

        self.assertEqual(child.status_code, 201, child.text)

        response = self.set_founders(tree_id, child.json()["id"])
        self.assertEqual(response.status_code, 400, response.text)
        self.assertIn("fundadora no puede tener progenitores", response.json()["detail"])

    def test_allows_auxiliary_person_without_progenitors_after_founder_is_defined(self):
        tree = self.create_tree()
        tree_id = tree["id"]

        founder = self.create_person(tree_id, "Fundadora")
        self.assertEqual(founder.status_code, 201, founder.text)
        self.assertEqual(self.set_founders(tree_id, founder.json()["id"]).status_code, 200)

        response = self.create_person(tree_id, "Nodo Suelto")
        self.assertEqual(response.status_code, 201, response.text)

    def test_allows_update_that_leaves_person_as_auxiliary_without_progenitors(self):
        tree = self.create_tree()
        tree_id = tree["id"]

        founder = self.create_person(tree_id, "Fundadora")
        self.assertEqual(self.set_founders(tree_id, founder.json()["id"]).status_code, 200)
        child = self.create_person(tree_id, "Hijo", progenitor_ids=[founder.json()["id"]])

        response = self.update_person(tree_id, child.json()["id"], progenitor_ids=[])
        self.assertEqual(response.status_code, 200, response.text)

    def test_reject_deleting_founder_person(self):
        tree = self.create_tree()
        tree_id = tree["id"]

        founder = self.create_person(tree_id, "Fundadora")
        self.assertEqual(self.set_founders(tree_id, founder.json()["id"]).status_code, 200)

        response = self.client.delete(f"/trees/{tree_id}/persons/{founder.json()['id']}")
        self.assertEqual(response.status_code, 400, response.text)
        self.assertIn("persona fundadora", response.json()["detail"])

    def test_large_chain_and_branch_counts_stay_consistent(self):
        tree = self.create_tree("Large Tree")
        tree_id = tree["id"]

        founder = self.create_person(tree_id, "Ancestro")
        self.assertEqual(founder.status_code, 201, founder.text)
        founder_id = founder.json()["id"]
        self.assertEqual(self.set_founders(tree_id, founder_id).status_code, 200)

        previous_id = founder_id
        created_ids = []
        for index in range(1, 9):
            response = self.create_person(tree_id, f"Desc {index}", progenitor_ids=[previous_id])
            self.assertEqual(response.status_code, 201, response.text)
            previous_id = response.json()["id"]
            created_ids.append(previous_id)

        sibling = self.create_person(tree_id, "Rama Corta", progenitor_ids=[founder_id])
        self.assertEqual(sibling.status_code, 201, sibling.text)

        branches = self.get_branches(tree_id)
        self.assertEqual(branches.status_code, 200, branches.text)
        self.assertEqual(
            branches.json(),
            [
                {"person_id": created_ids[0], "name": "Desc 1", "descendants_total": 7, "branch_link": None},
                {"person_id": sibling.json()["id"], "name": "Rama Corta", "descendants_total": 0, "branch_link": None},
            ],
        )

    def test_export_tree_as_text_uses_root_hierarchy(self):
        tree = self.create_tree("Árbol Exportable")
        tree_id = tree["id"]

        founder = self.create_person(tree_id, "Abuela")
        self.assertEqual(self.set_founders(tree_id, founder.json()["id"]).status_code, 200)
        child_b = self.create_person(tree_id, "Beto", progenitor_ids=[founder.json()["id"]])
        child_a = self.create_person(tree_id, "Ana", progenitor_ids=[founder.json()["id"]])
        grandchild = self.create_person(tree_id, "Clara", progenitor_ids=[child_a.json()["id"]])

        response = self.export_tree_as_text(tree_id)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(
            response.text.strip(),
            "Abuela\n"
            "Descendencia del fundador: 3 descendientes (2 hijos, 1 nieto)\n\n"
            "- Ana\n"
            "  - Clara\n"
            "- Beto",
        )
        self.assertIn('attachment; filename="Familia_Arbol_Exportable.txt"', response.headers["content-disposition"])

    def test_export_tree_as_text_uses_two_founder_nucleus(self):
        tree = self.create_tree("Núcleo Exportable")
        tree_id = tree["id"]

        founder_1 = self.create_person(tree_id, "Ana", gender="female")
        founder_2 = self.create_person(tree_id, "Luis", gender="male")
        self.assertEqual(self.set_founders(tree_id, founder_1.json()["id"], founder_2.json()["id"]).status_code, 200)
        child_b = self.create_person(tree_id, "Maria", progenitor_ids=[founder_1.json()["id"], founder_2.json()["id"]])
        child_a = self.create_person(tree_id, "Carlos", progenitor_ids=[founder_1.json()["id"], founder_2.json()["id"]])

        self.assertEqual(child_a.status_code, 201, child_a.text)
        self.assertEqual(child_b.status_code, 201, child_b.text)

        response = self.export_tree_as_text(tree_id)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(
            response.text.strip(),
            "Ana y Luis\n"
            "Descendencia del núcleo fundador: 2 descendientes (2 hijos)\n\n"
            "- Carlos\n"
            "- Maria",
        )

    def test_export_tree_requires_founder(self):
        tree = self.create_tree()
        tree_id = tree["id"]

        self.assertEqual(self.create_person(tree_id, "Sin Fundadora").status_code, 201)

        response = self.export_tree_as_text(tree_id)
        self.assertEqual(response.status_code, 400, response.text)
        self.assertIn("Define al menos un fundador", response.json()["detail"])


if __name__ == "__main__":
    unittest.main()
