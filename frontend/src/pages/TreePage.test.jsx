import { forwardRef, useImperativeHandle } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import TreePage from './TreePage';

vi.mock('../components/FamilyTree', () => ({
    default: forwardRef(({ persons, founderIds, onPersonClick, onAddChildClick }, ref) => {
        useImperativeHandle(ref, () => ({
            exportAsPdf: vi.fn().mockResolvedValue(undefined),
        }));
        return (
            <div data-testid="family-tree">
                {persons.length} personas · {founderIds.length} fundadores
                {persons.map((person) => (
                    <div key={person.id}>
                        <button type="button" onClick={() => onPersonClick(person)}>
                            {person.name}
                        </button>
                        <button type="button" onClick={() => onAddChildClick(person)}>
                            Agregar hijo {person.name}
                        </button>
                    </div>
                ))}
            </div>
        );
    }),
}));

vi.mock('../components/ShareModal', () => ({
    default: () => <div data-testid="share-modal">share-modal</div>,
}));

const apiMocks = vi.hoisted(() => ({
    getTree: vi.fn(),
    getTreePersons: vi.fn(),
    getTreeBranches: vi.fn(),
    createOrRegenerateBranchLink: vi.fn(),
    lockBranchLink: vi.fn(),
    unlockBranchLink: vi.fn(),
    exportTreeAsText: vi.fn(),
    createPerson: vi.fn(),
    createChildForPerson: vi.fn(),
    updatePerson: vi.fn(),
    deletePerson: vi.fn(),
    setTreeFounders: vi.fn(),
    updateTree: vi.fn(),
}));

vi.mock('../services/api', () => apiMocks);

const baseTree = {
    id: 42,
    name: 'Árbol QA',
    public_theme: 'amber',
    root_person_id: 1,
    founder_person_1_id: 1,
    founder_person_2_id: 2,
    descendants_total: 1,
    descendants_by_generation: [{ generation: 1, count: 1 }],
};

const basePersons = [
    { id: 1, name: 'Abuela', gender: 'female', birth_date: '1940-01-01', progenitor_ids: [], children_ids: [3], descendants_total: 1, descendants_by_generation: [{ generation: 1, count: 1 }] },
    { id: 2, name: 'Abuelo', gender: 'male', birth_date: '1938-01-01', progenitor_ids: [], children_ids: [3], descendants_total: 1, descendants_by_generation: [{ generation: 1, count: 1 }] },
    { id: 3, name: 'Hijo', gender: 'male', birth_date: '1970-01-01', progenitor_ids: [1, 2], children_ids: [], descendants_total: 0, descendants_by_generation: [] },
];

function mockTreeData({
    tree = baseTree,
    persons = basePersons,
    branches = [{ person_id: 3, name: 'Hijo', descendants_total: 0 }],
} = {}) {
    apiMocks.getTree.mockResolvedValue({ data: tree });
    apiMocks.getTreePersons.mockResolvedValue({ data: persons });
    apiMocks.getTreeBranches.mockResolvedValue({ data: branches });
}

function renderTreePage() {
    return render(
        <MemoryRouter initialEntries={['/tree/42']}>
            <Routes>
                <Route path="/tree/:treeId" element={<TreePage />} />
                <Route path="/branch/:token" element={<div>branch-public-page</div>} />
            </Routes>
        </MemoryRouter>
    );
}

function fillBirthDate(label = 'Fecha de nacimiento', value = '1980-01-01') {
    fireEvent.change(screen.getByLabelText(label), {
        target: { value },
    });
}

describe('TreePage V2 visualization', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        Object.assign(navigator, {
            clipboard: {
                writeText: vi.fn(),
            },
        });
        Object.assign(URL, {
            createObjectURL: vi.fn(() => 'blob:test'),
            revokeObjectURL: vi.fn(),
        });
    });

    it('renders founders and main branches', async () => {
        mockTreeData();

        renderTreePage();

        expect(await screen.findByText('Fundadores del árbol')).toBeInTheDocument();
        expect(screen.getAllByText('Abuela').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Abuelo').length).toBeGreaterThan(0);
        expect(screen.getByText('Ramas principales')).toBeInTheDocument();
        expect(screen.getByText('Sin descendientes registrados debajo de esta rama')).toBeInTheDocument();
        expect(screen.getByText('Descendencia del núcleo fundador')).toBeInTheDocument();
        expect(screen.getByText('1 descendiente')).toBeInTheDocument();
        expect(screen.getByText('1 hijo')).toBeInTheDocument();
        expect(screen.getByTestId('family-tree')).toHaveTextContent('3 personas · 2 fundadores');
        expect(screen.queryByText('Progenitores externos')).not.toBeInTheDocument();
    });

    it('saves founders through the V2 endpoint', async () => {
        mockTreeData({
            tree: {
                id: 42,
                name: 'Árbol QA',
                root_person_id: null,
                founder_person_1_id: null,
                founder_person_2_id: null,
            },
            branches: [],
        });
        apiMocks.setTreeFounders.mockResolvedValue({ data: baseTree });

        renderTreePage();

        await screen.findByText('Fundadores del árbol');
        const combos = screen.getAllByRole('combobox');
        fireEvent.change(combos[0], { target: { value: '1' } });
        fireEvent.change(combos[1], { target: { value: '2' } });
        fireEvent.click(screen.getByRole('button', { name: 'Guardar fundadores' }));

        await waitFor(() => {
            expect(apiMocks.setTreeFounders).toHaveBeenCalledWith('42', 1, 2);
        });
    });

    it('saves the public characteristic color from the admin page', async () => {
        mockTreeData();
        apiMocks.updateTree.mockResolvedValue({
            data: {
                ...baseTree,
                public_theme: 'rose',
            },
        });

        renderTreePage();

        await screen.findByText('Color característico');
        fireEvent.click(screen.getByRole('button', { name: 'Rosa' }));

        await waitFor(() => {
            expect(apiMocks.updateTree).toHaveBeenCalledWith('42', { public_theme: 'rose' });
        });
        expect(await screen.findByText('Color característico actualizado.')).toBeInTheDocument();
    });

    it('allows loose people before the first founder exists', async () => {
        mockTreeData({
            tree: {
                id: 42,
                name: 'Árbol QA',
                root_person_id: null,
                founder_person_1_id: null,
                founder_person_2_id: null,
            },
            persons: [{ id: 1, name: 'Candidata', gender: 'female', birth_date: '1980-01-01', progenitor_ids: [], children_ids: [] }],
            branches: [],
        });
        apiMocks.createPerson.mockResolvedValue({
            data: { id: 2, name: 'Candidato', gender: 'male', progenitor_ids: [] },
        });

        renderTreePage();

        await screen.findByText('Fundadores del árbol');
        fireEvent.click(screen.getByRole('button', { name: '+ Agregar Persona' }));
        fireEvent.change(screen.getByPlaceholderText('Ej: Juan Pérez'), {
            target: { value: 'Candidato' },
        });
        fireEvent.change(screen.getAllByRole('combobox').slice(-3)[0], {
            target: { value: 'male' },
        });
        fillBirthDate();
        fireEvent.click(screen.getByRole('button', { name: 'Agregar' }));

        await waitFor(() => {
            expect(apiMocks.createPerson).toHaveBeenCalledWith('42', {
                name: 'Candidato',
                gender: 'male',
                birth_date: '1980-01-01',
                progenitor_ids: [],
            });
        });
    });

    it('allows auxiliary people without progenitors once founders exist', async () => {
        mockTreeData();
        apiMocks.createPerson.mockResolvedValue({
            data: { id: 4, name: 'Nodo Suelto', gender: 'female', progenitor_ids: [] },
        });

        renderTreePage();

        await screen.findByText('Fundadores del árbol');
        fireEvent.click(screen.getByRole('button', { name: '+ Agregar Persona' }));
        fireEvent.change(screen.getByPlaceholderText('Ej: Juan Pérez'), {
            target: { value: 'Nodo Suelto' },
        });
        fireEvent.change(screen.getAllByRole('combobox').slice(-3)[0], {
            target: { value: 'female' },
        });
        fillBirthDate();
        const progenitorSelects = screen.getAllByRole('combobox').slice(-2);
        fireEvent.change(progenitorSelects[0], { target: { value: '' } });
        fireEvent.change(progenitorSelects[1], { target: { value: '' } });
        fireEvent.click(screen.getByRole('button', { name: 'Agregar' }));

        await waitFor(() => {
            expect(apiMocks.createPerson).toHaveBeenCalledWith('42', {
                name: 'Nodo Suelto',
                gender: 'female',
                birth_date: '1980-01-01',
                progenitor_ids: [],
            });
        });
    });

    it('creates a child with both founders through progenitor_ids', async () => {
        mockTreeData();
        apiMocks.createPerson.mockResolvedValue({
            data: { id: 4, name: 'Hija', gender: 'female', progenitor_ids: [1, 2] },
        });

        renderTreePage();

        await screen.findByText('Fundadores del árbol');
        fireEvent.click(screen.getByRole('button', { name: '+ Agregar Persona' }));
        fireEvent.change(screen.getByPlaceholderText('Ej: Juan Pérez'), {
            target: { value: 'Hija' },
        });
        fireEvent.change(screen.getAllByRole('combobox').slice(-3)[0], {
            target: { value: 'female' },
        });
        fillBirthDate();
        fireEvent.click(screen.getByRole('button', { name: 'Asignar ambos fundadores' }));
        fireEvent.click(screen.getByRole('button', { name: 'Agregar' }));

        await waitFor(() => {
            expect(apiMocks.createPerson).toHaveBeenCalledWith('42', {
                name: 'Hija',
                gender: 'female',
                birth_date: '1980-01-01',
                progenitor_ids: [1, 2],
            });
        });
    });

    it('blocks two progenitors from different calculable generations', async () => {
        mockTreeData();

        renderTreePage();

        await screen.findByText('Fundadores del árbol');
        fireEvent.click(screen.getByRole('button', { name: '+ Agregar Persona' }));
        fireEvent.change(screen.getByPlaceholderText('Ej: Juan Pérez'), {
            target: { value: 'Persona Inválida' },
        });
        fireEvent.change(screen.getAllByRole('combobox').slice(-3)[0], {
            target: { value: 'female' },
        });
        fillBirthDate();
        const progenitorSelects = screen.getAllByRole('combobox').slice(-2);
        fireEvent.change(progenitorSelects[0], { target: { value: '1' } });
        fireEvent.change(progenitorSelects[1], { target: { value: '3' } });
        fireEvent.click(screen.getByRole('button', { name: 'Agregar' }));

        expect(screen.getByText('Los dos progenitores deben pertenecer a la misma generación del árbol')).toBeInTheDocument();
        expect(apiMocks.createPerson).not.toHaveBeenCalled();
    });

    it('adds a child from an existing person through the transactional endpoint', async () => {
        mockTreeData();
        apiMocks.createChildForPerson.mockResolvedValue({
            data: { child: { id: 4, name: 'Nieta', gender: 'female', progenitor_ids: [3] } },
        });

        renderTreePage();

        await screen.findByText('Fundadores del árbol');
        fireEvent.click(screen.getByRole('button', { name: 'Agregar hijo Hijo' }));
        fireEvent.change(screen.getByPlaceholderText('Ej: Sofía Pérez'), {
            target: { value: 'Nieta' },
        });
        fireEvent.change(screen.getAllByRole('combobox').slice(-1)[0], {
            target: { value: 'female' },
        });
        fillBirthDate('Fecha de nacimiento del hijo', '2020-01-01');
        fireEvent.click(screen.getByRole('button', { name: 'Agregar hijo' }));

        await waitFor(() => {
            expect(apiMocks.createChildForPerson).toHaveBeenCalledWith('42', 3, {
                child: { name: 'Nieta', gender: 'female', birth_date: '2020-01-01' },
                second_parent_mode: 'none',
            });
        });
    });

    it('adds a child from a founder using both founders automatically', async () => {
        mockTreeData();
        apiMocks.createChildForPerson.mockResolvedValue({
            data: { child: { id: 4, name: 'Hija Fundadora', gender: 'female', progenitor_ids: [1, 2] } },
        });

        renderTreePage();

        await screen.findByText('Fundadores del árbol');
        fireEvent.click(screen.getByRole('button', { name: 'Agregar hijo Abuela' }));
        fireEvent.change(screen.getByPlaceholderText('Ej: Sofía Pérez'), {
            target: { value: 'Hija Fundadora' },
        });
        fireEvent.change(screen.getAllByRole('combobox').slice(-1)[0], {
            target: { value: 'female' },
        });
        fillBirthDate('Fecha de nacimiento del hijo', '2020-01-01');
        fireEvent.click(screen.getByRole('button', { name: 'Agregar hijo' }));

        await waitFor(() => {
            expect(apiMocks.createChildForPerson).toHaveBeenCalledWith('42', 1, {
                child: { name: 'Hija Fundadora', gender: 'female', birth_date: '2020-01-01' },
                second_parent_mode: 'existing',
                second_parent_existing_id: 2,
            });
        });
    });

    it('edits a person from the side panel without rewriting progenitors', async () => {
        mockTreeData();
        apiMocks.updatePerson.mockResolvedValue({
            data: { id: 3, name: 'Hijo Actualizado', gender: 'male', progenitor_ids: [1, 2] },
        });

        renderTreePage();

        await screen.findByText('Fundadores del árbol');
        fireEvent.click(screen.getByRole('button', { name: 'Hijo' }));

        expect(await screen.findByText('Editar Persona')).toBeInTheDocument();
        expect(screen.getByText('Progenitores actuales')).toBeInTheDocument();
        expect(screen.getByText('Abuela - Femenino')).toBeInTheDocument();
        expect(screen.getByText('Abuelo - Masculino')).toBeInTheDocument();

        fireEvent.change(screen.getByDisplayValue('Hijo'), {
            target: { value: 'Hijo Actualizado' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

        await waitFor(() => {
            expect(apiMocks.updatePerson).toHaveBeenCalledWith('42', 3, {
                name: 'Hijo Actualizado',
                gender: 'male',
                birth_date: '1970-01-01',
            });
        });
    });

    it('hides external progenitors from the edit panel', async () => {
        mockTreeData({
            persons: [
                ...basePersons,
                { id: 4, name: 'Sofie Externa', gender: 'female', progenitor_ids: [], children_ids: [5] },
                { id: 5, name: 'Nora API', gender: 'female', progenitor_ids: [3, 4], children_ids: [] },
            ],
        });

        renderTreePage();

        await screen.findByText('Fundadores del árbol');
        fireEvent.click(screen.getByRole('button', { name: 'Nora API' }));

        expect(await screen.findByText('Editar Persona')).toBeInTheDocument();
        expect(screen.getByText('Hijo - Masculino')).toBeInTheDocument();
        expect(screen.queryByText('Sofie Externa - Femenino')).not.toBeInTheDocument();
    });

    it('generates and copies a private branch link', async () => {
        mockTreeData({
            branches: [{ person_id: 3, name: 'Hijo', descendants_total: 0, branch_link: null }],
        });
        apiMocks.getTreeBranches
            .mockResolvedValueOnce({
                data: [{ person_id: 3, name: 'Hijo', descendants_total: 0, branch_link: null }],
            })
            .mockResolvedValueOnce({
                data: [{
                    person_id: 3,
                    name: 'Hijo',
                    descendants_total: 0,
                    branch_link: { id: 9, token: 'abc123', status: 'draft', published_at: null, locked_at: null },
                }],
            });
        apiMocks.createOrRegenerateBranchLink.mockResolvedValue({
            data: { id: 9, tree_id: 42, root_person_id: 3, root_person_name: 'Hijo', token: 'abc123', status: 'draft', published_at: null, locked_at: null },
        });

        renderTreePage();

        await screen.findByText('Ramas principales');
        fireEvent.click(screen.getByRole('button', { name: 'Generar link' }));

        await waitFor(() => {
            expect(apiMocks.createOrRegenerateBranchLink).toHaveBeenCalledWith('42', 3);
        });
        expect(await screen.findByText('Link listo para Hijo.')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Copiar link' }));

        await waitFor(() => {
            expect(navigator.clipboard.writeText).toHaveBeenCalledWith('http://localhost:3000/branch/abc123');
        });
        expect(await screen.findByText('Link copiado para Hijo.')).toBeInTheDocument();
    });

    it('navigates to the public branch page', async () => {
        mockTreeData({
            branches: [{
                person_id: 3,
                name: 'Hijo',
                descendants_total: 0,
                branch_link: { id: 9, token: 'abc123', status: 'published', published_at: '2026-06-19T10:00:00', locked_at: null },
            }],
        });

        renderTreePage();

        await screen.findByText('Ramas principales');
        fireEvent.click(screen.getByRole('button', { name: 'Revisar rama' }));

        expect(await screen.findByText('branch-public-page')).toBeInTheDocument();
    });

    it('exports the current tree as text', async () => {
        mockTreeData({ branches: [] });
        apiMocks.exportTreeAsText.mockResolvedValue({
            data: new Blob(['Abuela\n- Hijo'], { type: 'text/plain' }),
        });
        const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

        renderTreePage();

        await screen.findByText('Fundadores del árbol');
        fireEvent.click(screen.getByRole('button', { name: 'Exportar TXT' }));

        await waitFor(() => {
            expect(apiMocks.exportTreeAsText).toHaveBeenCalledWith('42');
        });
        expect(await screen.findByText('Exportación TXT lista.')).toBeInTheDocument();

        clickSpy.mockRestore();
    });
});
