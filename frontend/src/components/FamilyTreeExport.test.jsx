import { createRef } from 'react';
import { act, render, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import FamilyTree from './FamilyTree';
import { PUBLIC_ATTRIBUTION_TEXT } from './PublicAttribution';
import { toPng } from 'html-to-image';

const pdfMocks = vi.hoisted(() => ({
    addImage: vi.fn(),
    save: vi.fn(),
    setFontSize: vi.fn(),
    setTextColor: vi.fn(),
    text: vi.fn(),
}));

vi.mock('html-to-image', () => ({
    toPng: vi.fn().mockResolvedValue('data:image/png;base64,test'),
}));

vi.mock('jspdf', () => ({
    default: vi.fn().mockImplementation(() => pdfMocks),
}));

vi.mock('@xyflow/react', async () => {
    const React = await import('react');

    return {
        Background: () => null,
        BaseEdge: () => null,
        Controls: () => null,
        Handle: () => null,
        MiniMap: () => null,
        Position: {
            Top: 'top',
            Bottom: 'bottom',
            Left: 'left',
            Right: 'right',
        },
        ReactFlow: ({ children, nodes = [], edges = [], nodeTypes = {}, edgeTypes = {}, onInit }) => {
            React.useEffect(() => {
                onInit({
                    getNodesBounds: () => ({ width: 400, height: 300 }),
                    fitView: vi.fn(),
                });
            }, [onInit]);

            return (
                <div>
                    <div className="react-flow__viewport">
                        <svg>
                            {edges.map((edge) => {
                                const EdgeComponent = edgeTypes[edge.type];
                                return EdgeComponent ? (
                                    <EdgeComponent
                                        key={edge.id}
                                        id={edge.id}
                                        sourceX={0}
                                        sourceY={0}
                                        targetX={100}
                                        targetY={100}
                                        data={edge.data}
                                        style={edge.style}
                                    />
                                ) : null;
                            })}
                        </svg>
                        {nodes.map((node) => {
                            const NodeComponent = nodeTypes[node.type];
                            return NodeComponent ? (
                                <div key={node.id} data-testid={`flow-node-${node.id}`}>
                                    <NodeComponent data={node.data} />
                                </div>
                            ) : null;
                        })}
                    </div>
                    {children}
                </div>
            );
        },
        getViewportForBounds: () => ({ x: 10, y: 20, zoom: 0.8 }),
        useEdgesState: (initialEdges) => [initialEdges, vi.fn(), vi.fn()],
        useNodesState: (initialNodes) => [initialNodes, vi.fn(), vi.fn()],
    };
});

describe('FamilyTree PDF export', () => {
    it('adds the public attribution to exported PDFs', async () => {
        const ref = createRef();

        toPng.mockImplementationOnce((element) => {
            expect(element.textContent).not.toContain('Agregar hijo');
            expect(element.querySelector('path.react-flow__edge-path')).toBeTruthy();
            return Promise.resolve('data:image/png;base64,test');
        });

        render(
            <FamilyTree
                ref={ref}
                persons={[
                    { id: 1, name: 'Ana', gender: 'female', progenitor_ids: [] },
                    { id: 2, name: 'Luis', gender: 'male', progenitor_ids: [1] },
                ]}
                founderIds={[1]}
                onAddChildClick={vi.fn()}
            />
        );

        await waitFor(() => {
            expect(ref.current).toBeTruthy();
        });

        await act(async () => {
            await ref.current.exportAsPdf('tree.pdf');
        });

        expect(toPng).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({
                backgroundColor: '#f9fafb',
                pixelRatio: 2,
                cacheBust: true,
                includeQueryParams: true,
                imagePlaceholder: expect.stringMatching(/^data:image\//),
            })
        );
        expect(pdfMocks.setFontSize).toHaveBeenCalledWith(expect.any(Number));
        expect(pdfMocks.setFontSize.mock.calls.at(-1)[0]).toBeGreaterThanOrEqual(20);
        expect(pdfMocks.setFontSize.mock.calls.at(-1)[0]).toBeLessThanOrEqual(36);
        expect(pdfMocks.text).toHaveBeenCalledWith(
            PUBLIC_ATTRIBUTION_TEXT,
            expect.any(Number),
            48,
            { align: 'right' }
        );
        expect(pdfMocks.save).toHaveBeenCalledWith('tree.pdf');
    });

    it('loads person photos with anonymous CORS for canvas-safe exports', () => {
        render(
            <FamilyTree
                persons={[
                    {
                        id: 1,
                        name: 'Ana',
                        gender: 'female',
                        photo_url: 'https://media.example.test/trees/1/persons/1/photos/a.jpg',
                        progenitor_ids: [],
                    },
                ]}
                founderIds={[1]}
            />
        );

        const photo = document.querySelector('img[alt="Foto de Ana"]');
        expect(photo).toBeTruthy();
        expect(photo.getAttribute('crossorigin')).toBe('anonymous');
    });
});
