import { StrictMode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi, describe, it, beforeEach, expect } from 'vitest';

import BranchPage from './BranchPage';

const apiMocks = vi.hoisted(() => ({
    getPublicBranch: vi.fn(),
    saveBranchDraft: vi.fn(),
    getBranchPreview: vi.fn(),
}));

vi.mock('../services/api', () => apiMocks);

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

describe('BranchPage phase 3', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('renders branch welcome information', async () => {
        apiMocks.getPublicBranch.mockResolvedValue({
            data: {
                token: 'token-123',
                status: 'draft',
                tree_name: 'Árbol QA',
                root_person: { id: 2, name: 'Carlos Pérez' },
                draft: { persons: [], relationships: [] },
            },
        });

        renderBranchPage('token-123');

        expect(await screen.findByText('Estamos completando la familia de Carlos Pérez')).toBeInTheDocument();
        expect(screen.getByText('Árbol: Árbol QA')).toBeInTheDocument();
        expect(screen.getByText('draft')).toBeInTheDocument();
        expect(screen.getByText('Borrador de la rama')).toBeInTheDocument();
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

    it('saves the full draft payload', async () => {
        apiMocks.getPublicBranch.mockResolvedValue({
            data: {
                token: 'token-123',
                status: 'draft',
                tree_name: 'Árbol QA',
                root_person: { id: 2, name: 'Carlos Pérez' },
                draft: { persons: [], relationships: [] },
            },
        });
        apiMocks.saveBranchDraft.mockResolvedValue({
            data: {
                token: 'token-123',
                status: 'draft',
                tree_name: 'Árbol QA',
                root_person: { id: 2, name: 'Carlos Pérez' },
                draft: {
                    persons: [{ local_key: '1', name: 'Ana Pérez' }],
                    relationships: [{ parent_key: null, child_key: '1' }],
                },
            },
        });
        apiMocks.getBranchPreview.mockResolvedValue({
            data: {
                root: {
                    local_key: null,
                    name: 'Carlos Pérez',
                    children: [{ local_key: '1', name: 'Ana Pérez', children: [] }],
                },
                warnings: [],
            },
        });

        renderBranchPage('token-123');

        const editor = await screen.findByLabelText('Editor de borrador');
        fireEvent.change(editor, {
            target: {
                value: JSON.stringify(
                    {
                        persons: [{ local_key: '1', name: 'Ana Pérez' }],
                        relationships: [{ parent_key: null, child_key: '1' }],
                    },
                    null,
                    2
                ),
            },
        });

        fireEvent.click(screen.getByText('Guardar borrador'));

        await waitFor(() => {
            expect(apiMocks.saveBranchDraft).toHaveBeenCalledWith('token-123', {
                persons: [{ local_key: '1', name: 'Ana Pérez' }],
                relationships: [{ parent_key: null, child_key: '1' }],
            });
        });

        expect(await screen.findByText('Borrador guardado.')).toBeInTheDocument();

        fireEvent.click(screen.getByText('Ver vista previa'));

        expect(await screen.findByText('Vista previa')).toBeInTheDocument();
        expect(screen.getAllByText((content) => content.includes('Ana Pérez')).length).toBeGreaterThan(0);
    });

    it('shows read only state for published branches', async () => {
        apiMocks.getPublicBranch.mockResolvedValue({
            data: {
                token: 'token-123',
                status: 'published',
                tree_name: 'Árbol QA',
                root_person: { id: 2, name: 'Carlos Pérez' },
                draft: { persons: [], relationships: [] },
            },
        });

        renderBranchPage('token-readonly');

        const editor = await screen.findByLabelText('Editor de borrador');
        expect(editor.readOnly).toBe(true);
        expect(screen.getByText('Esta rama está en solo lectura.')).toBeInTheDocument();
        expect(screen.getByText('Guardar borrador')).toBeDisabled();
    });
});
