import { StrictMode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { vi, describe, it, beforeEach, expect } from 'vitest';

import BranchPage from './BranchPage';
import { PUBLIC_ATTRIBUTION_TEXT } from '../components/PublicAttribution';

const apiMocks = vi.hoisted(() => ({
    getPublicBranch: vi.fn(),
    publishBranch: vi.fn(),
    saveBranchDraft: vi.fn(),
    createBranchDraftPhotoUpload: vi.fn(),
    commitBranchDraftPhoto: vi.fn(),
    removeBranchDraftPhoto: vi.fn(),
}));

vi.mock('../services/api', () => apiMocks);

vi.mock('../components/PhotoUploader', () => ({
    default: ({ name, photoUrl, helperText, removePhoto, onPhotoChange }) => (
        <div data-testid="photo-uploader">
            <span>{name}</span>
            <span>{photoUrl || 'sin-foto'}</span>
            <span>{helperText}</span>
            {photoUrl && (
                <button
                    type="button"
                    onClick={async () => {
                        const response = await removePhoto();
                        onPhotoChange(response.data.photo_url || null);
                    }}
                >
                    Quitar foto mock
                </button>
            )}
        </div>
    ),
}));

vi.mock('../components/FamilyTree', () => ({
    default: ({ persons, onPersonClick, readOnly, className = '' }) => (
        <div data-testid="branch-family-tree" data-readonly={readOnly ? 'yes' : 'no'} className={className}>
            {persons.map((person) => (
                <button
                    key={person.id}
                    type="button"
                    onClick={() => onPersonClick?.(person)}
                >
                    Seleccionar {person.name}
                </button>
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

function branchResponse(overrides = {}) {
    return {
        token: 'token-123',
        status: 'draft',
        tree_name: 'Árbol QA',
        root_person: { id: 2, name: 'Carlos Pérez', gender: 'male', birth_date: '1980-01-01', photo_url: null },
        draft: { persons: [], relationships: [] },
        ...overrides,
    };
}

describe('BranchPage collaborative UX', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.stubGlobal('confirm', vi.fn(() => true));
        vi.stubGlobal('scrollTo', vi.fn());
        vi.stubGlobal('requestAnimationFrame', (callback) => {
            callback();
            return 1;
        });
        vi.useRealTimers();
    });

    it('renders the mobile-first collaborative shell', async () => {
        apiMocks.getPublicBranch.mockResolvedValue({ data: branchResponse() });

        renderBranchPage();

        expect(await screen.findByText('Familia de Carlos Pérez')).toBeInTheDocument();
        expect(screen.getByText(PUBLIC_ATTRIBUTION_TEXT)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Elegir familiar' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Completar' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Vista previa' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Revisar' })).toBeInTheDocument();
        expect(screen.getByText('Esta persona ya existe en el árbol. Puedes agregar sus hijos para completar la rama.')).toBeInTheDocument();
    });

    it('adds a child with only a name and saves it immediately as draft', async () => {
        apiMocks.getPublicBranch.mockResolvedValue({ data: branchResponse({ token: 'token-add' }) });
        apiMocks.saveBranchDraft.mockImplementation(async (_token, payload) => ({
            data: branchResponse({ token: 'token-add', draft: payload }),
        }));
        const randomUuidSpy = vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValue('child-1');

        renderBranchPage('token-add');

        const input = await screen.findByPlaceholderText('Nombre de hijo/a de Carlos Pérez');
        fireEvent.change(input, { target: { value: 'Ana Pérez' } });
        fireEvent.click(screen.getByRole('button', { name: 'Agregar hijo' }));

        await waitFor(() => {
            expect(apiMocks.saveBranchDraft).toHaveBeenCalledWith('token-add', {
                persons: [{
                    local_key: 'child-1',
                    name: 'Ana Pérez',
                    gender: null,
                    birth_date: null,
                    photo_url: null,
                    photo_unavailable: false,
                }],
                relationships: [{ parent_key: null, child_key: 'child-1' }],
            });
        });

        expect(await screen.findByText('Raíz de la rama')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Ana Pérez.*Completar/s })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /Ana Pérez.*Completar/s }));
        expect(await screen.findByLabelText('Género')).toHaveValue('');
        expect(screen.getByTestId('photo-uploader')).toHaveTextContent('Ana Pérez');
        expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
        randomUuidSpy.mockRestore();
    });

    it('edits the selected person and sends photo_unavailable in the saved payload', async () => {
        const draft = {
            persons: [{ local_key: 'child-1', name: 'Ana Pérez', gender: null, birth_date: null, photo_url: null, photo_unavailable: false }],
            relationships: [{ parent_key: null, child_key: 'child-1' }],
        };
        apiMocks.getPublicBranch.mockResolvedValue({ data: branchResponse({ token: 'token-edit', draft }) });
        apiMocks.saveBranchDraft.mockImplementation(async (_token, payload) => ({
            data: branchResponse({ token: 'token-edit', draft: payload }),
        }));

        renderBranchPage('token-edit');

        fireEvent.click(await screen.findByRole('button', { name: /Ana Pérez.*Completar/s }));
        fireEvent.change(screen.getByLabelText('Género'), { target: { value: 'female' } });
        fireEvent.change(screen.getByLabelText('Fecha de nacimiento'), { target: { value: '2010-05-10' } });
        fireEvent.click(screen.getByLabelText('No tengo foto de esta persona'));
        fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));

        await waitFor(() => {
            expect(apiMocks.saveBranchDraft).toHaveBeenLastCalledWith('token-edit', {
                persons: [{
                    local_key: 'child-1',
                    name: 'Ana Pérez',
                    gender: 'female',
                    birth_date: '2010-05-10',
                    photo_url: null,
                    photo_unavailable: true,
                }],
                relationships: [{ parent_key: null, child_key: 'child-1' }],
            });
        });
    });

    it('shows compact family drawer indicators and selects a person from it', async () => {
        const draft = {
            persons: [
                { local_key: 'child-1', name: 'Ana Pérez', gender: 'female', birth_date: '2010-05-10', photo_url: null, photo_unavailable: true },
                { local_key: 'grandchild-1', name: 'Luis Pérez', gender: null, birth_date: null, photo_url: null, photo_unavailable: false },
            ],
            relationships: [
                { parent_key: null, child_key: 'child-1' },
                { parent_key: 'child-1', child_key: 'grandchild-1' },
            ],
        };
        apiMocks.getPublicBranch.mockResolvedValue({ data: branchResponse({ draft }) });

        renderBranchPage();

        fireEvent.click(await screen.findByRole('button', { name: 'Elegir familiar' }));
        const drawer = screen.getAllByText('Elegir familiar')[1].closest('aside');
        expect(within(drawer).getByText('Completa')).toBeInTheDocument();
        expect(within(drawer).getByText(/Falta género/)).toBeInTheDocument();

        fireEvent.click(within(drawer).getByRole('button', { name: /Luis Pérez/ }));
        expect(await screen.findByDisplayValue('Luis Pérez')).toBeInTheDocument();
        expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    });

    it('uses the preview tab as read-only navigation into editing', async () => {
        const draft = {
            persons: [{ local_key: 'child-1', name: 'Ana Pérez', gender: 'female', birth_date: '2010-05-10', photo_url: null, photo_unavailable: true }],
            relationships: [{ parent_key: null, child_key: 'child-1' }],
        };
        apiMocks.getPublicBranch.mockResolvedValue({ data: branchResponse({ draft }) });

        renderBranchPage();

        fireEvent.click(await screen.findByRole('button', { name: 'Vista previa' }));
        expect(screen.queryByRole('button', { name: 'Elegir familiar' })).not.toBeInTheDocument();
        expect(screen.queryByText('Ya está completo')).not.toBeInTheDocument();
        expect(screen.queryByText('Estás completando')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Completar' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Revisar' })).toBeInTheDocument();
        expect(screen.getByTestId('branch-family-tree')).toHaveAttribute('data-readonly', 'yes');
        fireEvent.click(screen.getByRole('button', { name: 'Seleccionar Ana Pérez' }));
        expect(await screen.findByDisplayValue('Ana Pérez')).toBeInTheDocument();
        expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    });

    it('scrolls to the top when returning to the complete tab', async () => {
        apiMocks.getPublicBranch.mockResolvedValue({ data: branchResponse() });

        renderBranchPage();

        fireEvent.click(await screen.findByRole('button', { name: 'Revisar' }));
        expect(window.scrollTo).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Completar' }));
        expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    });

    it('keeps publish disabled until the review has no pending items and no dirty changes', async () => {
        const draft = {
            persons: [{ local_key: 'child-1', name: 'Ana Pérez', gender: null, birth_date: null, photo_url: null, photo_unavailable: false }],
            relationships: [{ parent_key: null, child_key: 'child-1' }],
        };
        apiMocks.getPublicBranch.mockResolvedValue({ data: branchResponse({ draft }) });

        renderBranchPage();

        fireEvent.click(await screen.findByRole('button', { name: 'Revisar' }));
        expect(screen.queryByRole('button', { name: 'Elegir familiar' })).not.toBeInTheDocument();
        expect(screen.queryByText('Estás completando')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Completar' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Vista previa' })).toBeInTheDocument();
        expect(screen.getByText('Pendientes antes de publicar')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Publicar rama' })).toBeDisabled();
    });

    it('publishes a complete saved branch and switches to read-only tree', async () => {
        const draft = {
            persons: [{ local_key: 'child-1', name: 'Ana Pérez', gender: 'female', birth_date: '2010-05-10', photo_url: null, photo_unavailable: true }],
            relationships: [{ parent_key: null, child_key: 'child-1' }],
        };
        apiMocks.getPublicBranch.mockResolvedValue({ data: branchResponse({ token: 'token-publish', draft }) });
        apiMocks.publishBranch.mockResolvedValue({
            data: branchResponse({ token: 'token-publish', status: 'published', draft }),
        });

        renderBranchPage('token-publish');

        fireEvent.click(await screen.findByRole('button', { name: 'Revisar' }));
        fireEvent.click(screen.getByRole('button', { name: 'Publicar rama' }));

        await waitFor(() => {
            expect(apiMocks.publishBranch).toHaveBeenCalledWith('token-publish');
        });
        expect(await screen.findByText('Rama publicada')).toBeInTheDocument();
        expect(screen.getByText(PUBLIC_ATTRIBUTION_TEXT)).toBeInTheDocument();
        expect(screen.getByTestId('branch-family-tree')).toHaveAttribute('data-readonly', 'yes');
        expect(screen.getByTestId('branch-family-tree').parentElement).toHaveClass('h-[calc(100vh-110px)]');
        expect(screen.queryByRole('button', { name: 'Guardar borrador' })).not.toBeInTheDocument();
    });

    it('does not autosave when the branch is read only', async () => {
        const draft = {
            persons: [{ local_key: 'child-1', name: 'Ana Pérez', gender: 'female', birth_date: '2010-05-10', photo_url: null, photo_unavailable: true }],
            relationships: [{ parent_key: null, child_key: 'child-1' }],
        };
        apiMocks.getPublicBranch.mockResolvedValue({
            data: branchResponse({ token: 'token-readonly', status: 'published', draft }),
        });

        renderBranchPage('token-readonly');

        await screen.findByText('Rama publicada');
        expect(screen.getByText(PUBLIC_ATTRIBUTION_TEXT)).toBeInTheDocument();
        vi.useFakeTimers();
        await act(async () => {
            await vi.advanceTimersByTimeAsync(1500);
        });
        vi.useRealTimers();

        expect(apiMocks.saveBranchDraft).not.toHaveBeenCalled();
    });

    it('removes a draft photo without triggering a full draft autosave', async () => {
        const draft = {
            persons: [{
                local_key: 'child-1',
                name: 'Ana Pérez',
                gender: 'female',
                birth_date: '2010-05-10',
                photo_url: 'https://media-staging.example.test/branches/1/draft-persons/child-1/photos/a.jpg',
                photo_unavailable: false,
            }],
            relationships: [{ parent_key: null, child_key: 'child-1' }],
        };
        apiMocks.getPublicBranch.mockResolvedValue({ data: branchResponse({ token: 'token-remove-photo', draft }) });
        apiMocks.removeBranchDraftPhoto.mockResolvedValue({ data: { photo_url: null } });

        renderBranchPage('token-remove-photo');

        fireEvent.click(await screen.findByRole('button', { name: /Ana Pérez.*Listo/s }));
        fireEvent.click(screen.getByRole('button', { name: 'Quitar foto mock' }));

        await waitFor(() => {
            expect(apiMocks.removeBranchDraftPhoto).toHaveBeenCalledWith('token-remove-photo', 'child-1');
        });
        expect(await screen.findByTestId('photo-uploader')).toHaveTextContent('sin-foto');

        vi.useFakeTimers();
        await act(async () => {
            await vi.advanceTimersByTimeAsync(1500);
        });
        vi.useRealTimers();

        expect(apiMocks.saveBranchDraft).not.toHaveBeenCalled();
    });
});
