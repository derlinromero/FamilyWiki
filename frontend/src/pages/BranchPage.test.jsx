import { StrictMode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi, describe, it, beforeEach, expect } from 'vitest';

import BranchPage from './BranchPage';

const apiMocks = vi.hoisted(() => ({
    getPublicBranch: vi.fn(),
    publishBranch: vi.fn(),
    saveBranchDraft: vi.fn(),
}));

vi.mock('../services/api', () => apiMocks);

vi.mock('../components/FamilyTree', () => ({
    default: ({ persons, onPersonClick, onAddChildClick, readOnly, showNodeActions = true }) => (
        <div data-testid="branch-family-tree">
            {persons.map((person) => (
                <div key={person.id}>
                    <button
                        type="button"
                        onClick={() => onPersonClick?.(person)}
                    >
                        Seleccionar {person.name}
                    </button>
                    {!readOnly && showNodeActions && onAddChildClick && (
                        <button
                            type="button"
                            onClick={() => onAddChildClick(person)}
                        >
                            Agregar hijo a {person.name}
                        </button>
                    )}
                    <span>{person.progenitor_ids.join(',')}</span>
                </div>
            ))}
        </div>
    ),
}));

function renderBranchPage(token = 'token-123') {
    return render(
        <StrictMode>
            <MemoryRouter initialEntries={[`/branch/${token}`]}>
                <Routes>
                    <Route path="/branch/:token" element={<BranchPage />} />
                </Routes>
            </MemoryRouter>
        </StrictMode>
    );
}

function selectNewChildGender(value = 'female') {
    fireEvent.change(screen.getByLabelText('Género del hijo'), {
        target: { value },
    });
}

function fillNewChildBirthDate(value = '2010-05-10') {
    fireEvent.change(screen.getByLabelText('Fecha de nacimiento del hijo'), {
        target: { value },
    });
}

describe('BranchPage phase 5', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.stubGlobal('confirm', vi.fn(() => true));
        vi.useRealTimers();
    });

    it('renders branch welcome information and guided form', async () => {
        apiMocks.getPublicBranch.mockResolvedValue({
            data: {
                token: 'token-welcome',
                status: 'draft',
                tree_name: 'Árbol QA',
                root_person: { id: 2, name: 'Carlos Pérez', gender: 'male' },
                draft: { persons: [], relationships: [] },
            },
        });

        renderBranchPage('token-welcome');

        expect(await screen.findByText('Estamos completando la familia de Carlos Pérez')).toBeInTheDocument();
        expect(screen.getByText('Árbol: Árbol QA')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Formulario guiado' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Vista previa editable' })).toBeInTheDocument();
        expect(apiMocks.getPublicBranch).toHaveBeenCalledTimes(1);
    });

    it('renders invalid link message for missing token', async () => {
        apiMocks.getPublicBranch.mockRejectedValue({
            response: { status: 404 },
        });

        renderBranchPage('token-404');

        expect(await screen.findByText('Acceso no disponible')).toBeInTheDocument();
        expect(screen.getByText('Link inválido o expirado')).toBeInTheDocument();
    });

    it('adds a child from the guided form and saves the full draft payload', async () => {
        apiMocks.getPublicBranch.mockResolvedValue({
            data: {
                token: 'token-save',
                status: 'draft',
                tree_name: 'Árbol QA',
                root_person: { id: 2, name: 'Carlos Pérez', gender: 'male' },
                draft: { persons: [], relationships: [] },
            },
        });
        apiMocks.saveBranchDraft.mockResolvedValue({
            data: {
                token: 'token-save',
                status: 'draft',
                tree_name: 'Árbol QA',
                root_person: { id: 2, name: 'Carlos Pérez', gender: 'male' },
                draft: {
                    persons: [{ local_key: 'generated-key', name: 'Ana Pérez', gender: 'female', birth_date: '2010-05-10' }],
                    relationships: [{ parent_key: null, child_key: 'generated-key' }],
                },
            },
        });

        const randomUuidSpy = vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValue('generated-key');

        renderBranchPage('token-save');

        const input = await screen.findByPlaceholderText('Nombre de hijo/a de Carlos Pérez');
        fireEvent.change(input, { target: { value: 'Ana Pérez' } });
        selectNewChildGender('female');
        fillNewChildBirthDate('2010-05-10');
        fireEvent.click(screen.getByRole('button', { name: 'Agregar hijo' }));

        expect(await screen.findByText('Tienes cambios sin guardar.')).toBeInTheDocument();
        expect(screen.getAllByText('Ana Pérez').length).toBeGreaterThan(0);

        fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));

        await waitFor(() => {
            expect(apiMocks.saveBranchDraft).toHaveBeenCalledWith('token-save', {
                persons: [{ local_key: 'generated-key', name: 'Ana Pérez', gender: 'female', birth_date: '2010-05-10' }],
                relationships: [{ parent_key: null, child_key: 'generated-key' }],
            });
        });

        expect(await screen.findByText('Borrador guardado.')).toBeInTheDocument();
        randomUuidSpy.mockRestore();
    });

    it('edits and deletes nodes from the editable preview', async () => {
        apiMocks.getPublicBranch.mockResolvedValue({
            data: {
                token: 'token-preview',
                status: 'draft',
                tree_name: 'Árbol QA',
                root_person: { id: 2, name: 'Carlos Pérez', gender: 'male' },
                draft: {
                    persons: [
                        { local_key: 'child-1', name: 'Ana Pérez', gender: 'female', birth_date: '2010-05-10' },
                        { local_key: 'grandchild-1', name: 'Luis Pérez', gender: 'male', birth_date: '2020-06-15' },
                    ],
                    relationships: [
                        { parent_key: null, child_key: 'child-1' },
                        { parent_key: 'child-1', child_key: 'grandchild-1' },
                    ],
                },
            },
        });
        apiMocks.saveBranchDraft.mockImplementation(async (_token, payload) => ({
            data: {
                token: 'token-preview',
                status: 'draft',
                tree_name: 'Árbol QA',
                root_person: { id: 2, name: 'Carlos Pérez', gender: 'male' },
                draft: payload,
            },
        }));

        renderBranchPage('token-preview');

        await screen.findByText('Estamos completando la familia de Carlos Pérez');
        fireEvent.click(screen.getByRole('button', { name: 'Vista previa editable' }));

        expect(await screen.findByTestId('branch-family-tree')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Seleccionar Luis Pérez' })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Seleccionar Ana Pérez' }));
        fireEvent.click(screen.getByRole('button', { name: 'Editar información' }));
        fireEvent.change(screen.getByLabelText('Editar nombre de Ana Pérez'), {
            target: { value: 'Ana Gómez' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

        expect((await screen.findAllByText((content) => content.includes('Ana Gómez'))).length).toBeGreaterThan(0);
        expect(screen.getByText('Tienes cambios sin guardar.')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Seleccionar Ana Gómez' }));
        fireEvent.click(screen.getByRole('button', { name: 'Eliminar' }));

        await waitFor(() => {
            expect(screen.queryByText('Ana Gómez')).not.toBeInTheDocument();
            expect(screen.queryByText('Luis Pérez')).not.toBeInTheDocument();
        });
        expect(globalThis.confirm).toHaveBeenCalled();
    });

    it('warns about duplicate names under the same parent without blocking save', async () => {
        apiMocks.getPublicBranch.mockResolvedValue({
            data: {
                token: 'token-duplicate',
                status: 'draft',
                tree_name: 'Árbol QA',
                root_person: { id: 2, name: 'Carlos Pérez', gender: 'male' },
                draft: { persons: [], relationships: [] },
            },
        });

        const randomUuidSpy = vi.spyOn(globalThis.crypto, 'randomUUID')
            .mockReturnValueOnce('child-1')
            .mockReturnValueOnce('child-2');

        renderBranchPage('token-duplicate');

        const input = await screen.findByPlaceholderText('Nombre de hijo/a de Carlos Pérez');
        fireEvent.change(input, { target: { value: 'Ana Pérez' } });
        selectNewChildGender('female');
        fireEvent.click(screen.getByRole('button', { name: 'Agregar hijo' }));

        fireEvent.change(screen.getByPlaceholderText('Nombre de hijo/a de Carlos Pérez'), {
            target: { value: 'Ana Pérez' },
        });
        selectNewChildGender('female');
        fireEvent.click(screen.getByRole('button', { name: 'Agregar hijo' }));

        expect(await screen.findByText('Hay más de una persona llamada Ana Pérez bajo Carlos Pérez.')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Guardar borrador' })).toBeEnabled();
        randomUuidSpy.mockRestore();
    });

    it('blocks saving a draft that has more than two progenitors for one person', async () => {
        apiMocks.getPublicBranch.mockResolvedValue({
            data: {
                token: 'token-too-many-parents',
                status: 'draft',
                tree_name: 'Árbol QA',
                root_person: { id: 2, name: 'Carlos Pérez', gender: 'male' },
                draft: {
                    persons: [
                        { local_key: 'parent-2', name: 'Ana Pérez', gender: 'female', birth_date: '1980-01-01' },
                        { local_key: 'parent-3', name: 'Luis Pérez', gender: 'male', birth_date: '1980-01-01' },
                        { local_key: 'child-1', name: 'Sofía Pérez', gender: 'female', birth_date: '2010-01-01' },
                    ],
                    relationships: [
                        { parent_key: null, child_key: 'parent-2' },
                        { parent_key: null, child_key: 'parent-3' },
                        { parent_key: null, child_key: 'child-1' },
                        { parent_key: 'parent-2', child_key: 'child-1' },
                        { parent_key: 'parent-3', child_key: 'child-1' },
                    ],
                },
            },
        });

        renderBranchPage('token-too-many-parents');

        expect(await screen.findByText('Sofía Pérez no puede tener más de dos progenitores.')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Guardar borrador' })).toBeDisabled();
        expect(apiMocks.saveBranchDraft).not.toHaveBeenCalled();
    });

    it('shows read only state for published branches', async () => {
        apiMocks.getPublicBranch.mockResolvedValue({
            data: {
                token: 'token-readonly',
                status: 'published',
                tree_name: 'Árbol QA',
                root_person: { id: 2, name: 'Carlos Pérez', gender: 'male' },
                draft: { persons: [], relationships: [] },
            },
        });

        renderBranchPage('token-readonly');

        await screen.findByText('Estamos completando la familia de Carlos Pérez');
        expect(screen.getByText('Esta rama está en solo lectura.')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Guardar borrador' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Agregar hijo' })).toBeDisabled();
    });

    it('publishes a saved branch and switches to read only preview', async () => {
        apiMocks.getPublicBranch.mockResolvedValue({
            data: {
                token: 'token-publish',
                status: 'draft',
                tree_name: 'Árbol QA',
                root_person: { id: 2, name: 'Carlos Pérez', gender: 'male' },
                draft: {
                    persons: [{ local_key: 'child-1', name: 'Ana Pérez', gender: 'female', birth_date: '2010-05-10' }],
                    relationships: [{ parent_key: null, child_key: 'child-1' }],
                },
            },
        });
        apiMocks.publishBranch.mockResolvedValue({
            data: {
                token: 'token-publish',
                status: 'published',
                tree_name: 'Árbol QA',
                root_person: { id: 2, name: 'Carlos Pérez', gender: 'male' },
                draft: {
                    persons: [{ local_key: 'child-1', name: 'Ana Pérez', gender: 'female', birth_date: '2010-05-10' }],
                    relationships: [{ parent_key: null, child_key: 'child-1' }],
                },
            },
        });

        renderBranchPage('token-publish');

        await screen.findByText('Estamos completando la familia de Carlos Pérez');
        fireEvent.click(screen.getByRole('button', { name: 'Publicar rama' }));

        await waitFor(() => {
            expect(apiMocks.publishBranch).toHaveBeenCalledWith('token-publish');
        });

        expect(await screen.findByText('Rama publicada correctamente.')).toBeInTheDocument();
        expect(screen.getByText('Esta rama está en solo lectura.')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Guardar borrador' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Publicar rama' })).toBeDisabled();
    });

    it('keeps publish disabled when the branch is empty or has unsaved changes', async () => {
        apiMocks.getPublicBranch.mockResolvedValue({
            data: {
                token: 'token-publish-state',
                status: 'draft',
                tree_name: 'Árbol QA',
                root_person: { id: 2, name: 'Carlos Pérez', gender: 'male' },
                draft: { persons: [], relationships: [] },
            },
        });

        const randomUuidSpy = vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValue('child-1');

        renderBranchPage('token-publish-state');

        expect(await screen.findByRole('button', { name: 'Publicar rama' })).toBeDisabled();

        fireEvent.change(screen.getByPlaceholderText('Nombre de hijo/a de Carlos Pérez'), {
            target: { value: 'Ana Pérez' },
        });
        selectNewChildGender('female');
        fireEvent.click(screen.getByRole('button', { name: 'Agregar hijo' }));

        expect(screen.getByRole('button', { name: 'Publicar rama' })).toBeDisabled();
        randomUuidSpy.mockRestore();
    });

    it('autosaves the draft after the debounce delay', async () => {
        apiMocks.getPublicBranch.mockResolvedValue({
            data: {
                token: 'token-autosave',
                status: 'draft',
                tree_name: 'Árbol QA',
                root_person: { id: 2, name: 'Carlos Pérez', gender: 'male' },
                draft: { persons: [], relationships: [] },
            },
        });
        apiMocks.saveBranchDraft.mockResolvedValue({
            data: {
                token: 'token-autosave',
                status: 'draft',
                tree_name: 'Árbol QA',
                root_person: { id: 2, name: 'Carlos Pérez', gender: 'male' },
                draft: {
                    persons: [{ local_key: 'child-1', name: 'Ana Pérez', gender: 'female', birth_date: '2010-05-10' }],
                    relationships: [{ parent_key: null, child_key: 'child-1' }],
                },
            },
        });

        const randomUuidSpy = vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValue('child-1');

        renderBranchPage('token-autosave');

        const input = await screen.findByPlaceholderText('Nombre de hijo/a de Carlos Pérez');
        vi.useFakeTimers();
        fireEvent.change(input, { target: { value: 'Ana Pérez' } });
        selectNewChildGender('female');
        fillNewChildBirthDate('2010-05-10');
        fireEvent.click(screen.getByRole('button', { name: 'Agregar hijo' }));

        expect(screen.getByText('Tienes cambios sin guardar.')).toBeInTheDocument();

        await act(async () => {
            await vi.advanceTimersByTimeAsync(1000);
        });
        vi.useRealTimers();

        await waitFor(() => {
            expect(apiMocks.saveBranchDraft).toHaveBeenCalledWith('token-autosave', {
                persons: [{ local_key: 'child-1', name: 'Ana Pérez', gender: 'female', birth_date: '2010-05-10' }],
                relationships: [{ parent_key: null, child_key: 'child-1' }],
            });
        });

        await waitFor(() => {
            expect(screen.getByText('Borrador guardado.')).toBeInTheDocument();
        });
        randomUuidSpy.mockRestore();
    });

    it('keeps the current guided-form person selected after saving', async () => {
        const savedDraft = {
            persons: [
                { local_key: 'child-1', name: 'Ana Pérez', gender: 'female', birth_date: '2010-05-10' },
                { local_key: 'grandchild-1', name: 'Luis Pérez', gender: 'male', birth_date: '2020-06-15' },
            ],
            relationships: [
                { parent_key: null, child_key: 'child-1' },
                { parent_key: 'child-1', child_key: 'grandchild-1' },
            ],
        };

        apiMocks.getPublicBranch.mockResolvedValue({
            data: {
                token: 'token-preserve-parent',
                status: 'draft',
                tree_name: 'Árbol QA',
                root_person: { id: 2, name: 'Carlos Pérez', gender: 'male' },
                draft: savedDraft,
            },
        });
        apiMocks.saveBranchDraft.mockResolvedValue({
            data: {
                token: 'token-preserve-parent',
                status: 'draft',
                tree_name: 'Árbol QA',
                root_person: { id: 2, name: 'Carlos Pérez', gender: 'male' },
                draft: savedDraft,
            },
        });

        renderBranchPage('token-preserve-parent');

        const parentSelector = await screen.findByLabelText('Persona que estamos completando');
        fireEvent.change(parentSelector, { target: { value: 'child-1' } });

        expect(parentSelector).toHaveValue('child-1');

        fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));

        await waitFor(() => {
            expect(apiMocks.saveBranchDraft).toHaveBeenCalledWith('token-preserve-parent', savedDraft);
        });
        expect(parentSelector).toHaveValue('child-1');
        expect(screen.getByText('Borrador guardado.')).toBeInTheDocument();
    });

    it('does not autosave when the branch is read only', async () => {
        apiMocks.getPublicBranch.mockResolvedValue({
            data: {
                token: 'token-readonly-autosave',
                status: 'published',
                tree_name: 'Árbol QA',
                root_person: { id: 2, name: 'Carlos Pérez', gender: 'male' },
                draft: {
                    persons: [{ local_key: 'child-1', name: 'Ana Pérez', gender: 'female', birth_date: '2010-05-10' }],
                    relationships: [{ parent_key: null, child_key: 'child-1' }],
                },
            },
        });

        renderBranchPage('token-readonly-autosave');

        await screen.findByText('Estamos completando la familia de Carlos Pérez');
        vi.useFakeTimers();
        await act(async () => {
            await vi.advanceTimersByTimeAsync(1500);
        });
        vi.useRealTimers();

        expect(apiMocks.saveBranchDraft).not.toHaveBeenCalled();
    });

    it('keeps manual save available after an autosave error', async () => {
        apiMocks.getPublicBranch.mockResolvedValue({
            data: {
                token: 'token-autosave-error',
                status: 'draft',
                tree_name: 'Árbol QA',
                root_person: { id: 2, name: 'Carlos Pérez', gender: 'male' },
                draft: { persons: [], relationships: [] },
            },
        });
        apiMocks.saveBranchDraft
            .mockRejectedValueOnce({ response: { data: { detail: 'Fallo temporal de red' } } })
            .mockResolvedValueOnce({
                data: {
                    token: 'token-autosave-error',
                    status: 'draft',
                    tree_name: 'Árbol QA',
                    root_person: { id: 2, name: 'Carlos Pérez', gender: 'male' },
                    draft: {
                        persons: [{ local_key: 'child-1', name: 'Ana Pérez', gender: 'female', birth_date: '2010-05-10' }],
                        relationships: [{ parent_key: null, child_key: 'child-1' }],
                    },
                },
            });

        const randomUuidSpy = vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValue('child-1');

        renderBranchPage('token-autosave-error');

        const input = await screen.findByPlaceholderText('Nombre de hijo/a de Carlos Pérez');
        vi.useFakeTimers();
        fireEvent.change(input, { target: { value: 'Ana Pérez' } });
        selectNewChildGender('female');
        fillNewChildBirthDate('2010-05-10');
        fireEvent.click(screen.getByRole('button', { name: 'Agregar hijo' }));

        await act(async () => {
            await vi.advanceTimersByTimeAsync(1000);
        });
        vi.useRealTimers();

        await waitFor(() => {
            expect(screen.getByText('Error al guardar. Tus cambios siguen en esta página.')).toBeInTheDocument();
        });
        expect(screen.getByRole('button', { name: 'Guardar borrador' })).toBeEnabled();

        fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));

        await waitFor(() => {
            expect(apiMocks.saveBranchDraft).toHaveBeenCalledTimes(2);
        });

        await waitFor(() => {
            expect(screen.getByText('Borrador guardado.')).toBeInTheDocument();
        });
        randomUuidSpy.mockRestore();
    });
});
