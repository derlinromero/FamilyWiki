import { StrictMode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { render, screen } from '@testing-library/react';
import { vi, describe, it, beforeEach, expect } from 'vitest';

import BranchPage from './BranchPage';

const apiMocks = vi.hoisted(() => ({
    getPublicBranch: vi.fn(),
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

describe('BranchPage phase 2', () => {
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
            },
        });

        renderBranchPage('token-123');

        expect(await screen.findByText('Estamos completando la familia de Carlos Pérez')).toBeInTheDocument();
        expect(screen.getByText('Árbol: Árbol QA')).toBeInTheDocument();
        expect(screen.getByText('draft')).toBeInTheDocument();
        expect(screen.getByText('Esta rama estará disponible para colaboración en la siguiente fase.')).toBeInTheDocument();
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
});
