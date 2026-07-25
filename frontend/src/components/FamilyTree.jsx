import {
    forwardRef,
    useCallback,
    useEffect,
    useImperativeHandle,
    useMemo,
    useRef,
    useState,
} from 'react';
import {
    Background,
    BaseEdge,
    Controls,
    Handle,
    MiniMap,
    Position,
    ReactFlow,
    getViewportForBounds,
    useEdgesState,
    useNodesState,
} from '@xyflow/react';
import { toPng } from 'html-to-image';
import jsPDF from 'jspdf';
import '@xyflow/react/dist/style.css';
import { buildFamilyGraph } from './familyGraph';
import { formatCompactBirthDate } from '../utils/dates';
import { getInitials } from '../utils/photos';

const getGenderStyles = (gender) => {
    switch (gender) {
        case 'male':
            return {
                card: 'bg-blue-50 border-blue-400',
                header: 'bg-blue-100',
                minimap: '#93c5fd',
                icon: '♂',
            };
        case 'female':
            return {
                card: 'bg-pink-50 border-pink-400',
                header: 'bg-pink-100',
                minimap: '#fbcfe8',
                icon: '♀',
            };
        default:
            return {
                card: 'bg-gray-50 border-gray-400',
                header: 'bg-gray-100',
                minimap: '#d1d5db',
                icon: '?',
            };
    }
};

const PersonNode = ({ data }) => {
    const styles = getGenderStyles(data.gender);
    const hiddenHandleStyle = {
        width: 0,
        height: 0,
        minWidth: 0,
        minHeight: 0,
        opacity: 0,
        border: 0,
        background: 'transparent',
    };

    return (
        <div
            className={`w-44 rounded-lg shadow-lg border-2 cursor-pointer transition-all hover:shadow-xl ${data.isFounder ? 'border-amber-400 ring-2 ring-amber-300 bg-amber-50' : styles.card}`}
            onClick={data.onClick}
        >
            <Handle
                id="parents"
                type="target"
                position={Position.Top}
                style={hiddenHandleStyle}
            />
            <Handle
                id="children"
                type="source"
                position={Position.Bottom}
                style={hiddenHandleStyle}
            />
            <Handle
                id="spouse-left"
                type="source"
                position={Position.Left}
                style={hiddenHandleStyle}
            />
            <Handle
                id="spouse-right"
                type="source"
                position={Position.Right}
                style={hiddenHandleStyle}
            />

            <div className={`${data.isFounder ? 'bg-amber-100' : styles.header} rounded-t-md px-3 py-2`}>
                <div className="flex items-center gap-2">
                    <div className="h-16 w-16 shrink-0 overflow-hidden rounded-full border border-white bg-white">
                        {data.photo_url ? (
                            <img
                                src={data.photo_url}
                                alt={`Foto de ${data.label}`}
                                className="h-full w-full object-cover"
                            />
                        ) : (
                            <div className="flex h-full w-full items-center justify-center bg-white/70 text-base font-semibold text-gray-700">
                                {getInitials(data.label) || styles.icon}
                            </div>
                        )}
                    </div>
                    <span className="font-bold text-sm text-gray-900 break-words">{data.label}</span>
                </div>
            </div>

            <div className="px-3 py-2 space-y-1 text-center">
                {data.isFounder && (
                    <span className="inline-flex bg-amber-400 text-amber-950 text-xs px-2 py-0.5 rounded-full font-semibold">
                        FUNDADOR
                    </span>
                )}
                {data.birth_date && (
                    <div className="text-xs text-gray-600">{formatCompactBirthDate(data.birth_date)}</div>
                )}
                {data.childrenCount > 0 && (
                    <div className="text-xs text-gray-600">
                        {data.childrenCount} hijo{data.childrenCount !== 1 ? 's' : ''}
                    </div>
                )}
                {data.progenitorCount === 2 && (
                    <div className="text-xs text-slate-600">2 progenitores</div>
                )}
                {data.isDisconnected && (
                    <div className="text-xs font-medium text-red-700">Sin conectar</div>
                )}
                {data.onAddChild && (
                    <button
                        type="button"
                        onClick={(event) => {
                            event.stopPropagation();
                            data.onAddChild();
                        }}
                        className="mt-2 w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                        Agregar hijo
                    </button>
                )}
            </div>
        </div>
    );
};

const UnionNode = () => {
    const hiddenHandleStyle = {
        width: 0,
        height: 0,
        minWidth: 0,
        minHeight: 0,
        opacity: 0,
        border: 0,
        background: 'transparent',
    };

    return (
        <div className="w-px h-px pointer-events-none">
            <Handle
                id="parents"
                type="target"
                position={Position.Top}
                style={hiddenHandleStyle}
            />
            <Handle
                id="children"
                type="source"
                position={Position.Bottom}
                style={hiddenHandleStyle}
            />
        </div>
    );
};

const GenealogyEdge = ({ id, sourceX, sourceY, targetX, targetY, data = {}, style = {} }) => {
    let edgePath;

    if (data.role === 'partner') {
        edgePath = [
            `M ${sourceX} ${sourceY}`,
            `H ${targetX}`,
            `V ${targetY}`,
        ].join(' ');
    } else {
        const verticalGap = Math.max(targetY - sourceY, 0);
        const preferredMidY = sourceY + Math.max(44, Math.min(verticalGap / 2, 96));
        const targetClearance = 18;
        const midY = verticalGap > targetClearance
            ? Math.min(preferredMidY, targetY - targetClearance)
            : sourceY + verticalGap / 2;
        edgePath = [
            `M ${sourceX} ${sourceY}`,
            `V ${midY}`,
            `H ${targetX}`,
            `V ${targetY}`,
        ].join(' ');
    }

    return (
        <BaseEdge
            id={id}
            path={edgePath}
            style={{
                stroke: '#64748b',
                strokeWidth: 2,
                fill: 'none',
                ...style,
            }}
        />
    );
};

const nodeTypes = {
    person: PersonNode,
    union: UnionNode,
};

const edgeTypes = {
    genealogy: GenealogyEdge,
};

const FamilyTree = forwardRef(({
    persons,
    founderIds = [],
    onPersonClick,
    onAddChildClick,
    readOnly = false,
    showNodeActions = true,
    showControls = true,
    showMiniMap = true,
    className = 'h-full',
}, ref) => {
    const wrapperRef = useRef(null);
    const [reactFlowInstance, setReactFlowInstance] = useState(null);

    const calculateTreeLayout = useCallback((treePersons) => (
        buildFamilyGraph({
            persons: treePersons,
            founderIds,
            onPersonClick: onPersonClick || (() => {}),
            onAddChildClick: readOnly || !showNodeActions ? null : onAddChildClick,
        })
    ), [founderIds, onPersonClick, onAddChildClick, readOnly, showNodeActions]);

    const { nodes: layoutNodes, edges: layoutEdges } = useMemo(
        () => calculateTreeLayout(persons),
        [persons, calculateTreeLayout]
    );

    const [nodes, setNodes, onNodesChange] = useNodesState(layoutNodes);
    const [edges, setEdges, onEdgesChange] = useEdgesState(layoutEdges);
    const viewportKey = useMemo(() => (
        nodes
            .map((node) => `${node.id}:${Math.round(node.position.x)}:${Math.round(node.position.y)}`)
            .join('|')
    ), [nodes]);

    useEffect(() => {
        const { nodes: newNodes, edges: newEdges } = calculateTreeLayout(persons);
        setNodes(newNodes);
        setEdges(newEdges);
    }, [persons, calculateTreeLayout, setNodes, setEdges]);

    const fitTree = useCallback((duration = 0) => {
        if (!reactFlowInstance || nodes.length === 0) return undefined;

        const frameId = window.requestAnimationFrame(() => {
            reactFlowInstance.fitView({
                padding: 0.18,
                duration,
                includeHiddenNodes: false,
            });
        });

        return () => window.cancelAnimationFrame(frameId);
    }, [reactFlowInstance, nodes.length]);

    useEffect(() => fitTree(), [fitTree, viewportKey, edges.length]);

    useEffect(() => {
        if (!wrapperRef.current || typeof ResizeObserver === 'undefined') {
            return undefined;
        }

        const observer = new ResizeObserver(() => {
            fitTree();
        });
        observer.observe(wrapperRef.current);

        return () => observer.disconnect();
    }, [fitTree]);

    useImperativeHandle(ref, () => ({
        async exportAsPdf(fileName = 'family-tree.pdf') {
            const personNodes = nodes.filter((node) => node.type === 'person');
            if (!wrapperRef.current || personNodes.length === 0) {
                throw new Error('No hay datos suficientes para exportar el árbol');
            }

            const viewportElement = wrapperRef.current.querySelector('.react-flow__viewport');
            if (!viewportElement) {
                throw new Error('No se encontró la vista del grafo para exportar');
            }

            if (!reactFlowInstance) {
                throw new Error('La instancia del grafo todavía no está lista para exportar');
            }

            const bounds = reactFlowInstance.getNodesBounds(nodes);
            const padding = 80;
            const width = Math.max(Math.ceil(bounds.width + padding * 2), 1200);
            const height = Math.max(Math.ceil(bounds.height + padding * 2), 800);
            const viewport = getViewportForBounds(bounds, width, height, 0.1, 1, 0.1);

            const dataUrl = await toPng(viewportElement, {
                backgroundColor: '#f9fafb',
                width,
                height,
                pixelRatio: 2,
                style: {
                    width: `${width}px`,
                    height: `${height}px`,
                    transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`,
                    transformOrigin: '0 0',
                },
            });

            const orientation = width >= height ? 'landscape' : 'portrait';
            const pdf = new jsPDF({
                orientation,
                unit: 'px',
                format: [width, height],
                compress: true,
            });

            pdf.addImage(dataUrl, 'PNG', 0, 0, width, height, undefined, 'FAST');
            pdf.save(fileName);
        },
    }), [nodes, reactFlowInstance]);

    return (
        <div ref={wrapperRef} className={`w-full overflow-hidden rounded-lg border border-stone-200 bg-stone-50 ${className}`}>
            <ReactFlow
                nodes={nodes}
                edges={edges}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                nodeTypes={nodeTypes}
                edgeTypes={edgeTypes}
                onInit={setReactFlowInstance}
                nodesDraggable={false}
                nodesConnectable={false}
                nodesFocusable={false}
                edgesFocusable={false}
                elementsSelectable
                selectNodesOnDrag={false}
                panOnDrag
                zoomOnScroll
                zoomOnPinch
                fitView
                fitViewOptions={{ padding: 0.18, includeHiddenNodes: false }}
                minZoom={0.1}
                maxZoom={2}
                defaultViewport={{ x: 0, y: 0, zoom: 0.8 }}
                attributionPosition="bottom-left"
            >
                <Background color="#e5e7eb" gap={16} />
                {showControls && (
                    <Controls
                        showInteractive={false}
                        className="bg-white border-2 border-gray-300 rounded-lg shadow-lg"
                    />
                )}
                {showMiniMap && (
                    <MiniMap
                        nodeColor={(node) => (
                            node.type === 'union'
                                ? '#64748b'
                                : getGenderStyles(node.data.gender).minimap
                        )}
                        maskColor="rgba(0, 0, 0, 0.1)"
                        className="bg-white border-2 border-gray-300 rounded-lg shadow-lg"
                    />
                )}
            </ReactFlow>
        </div>
    );
});

FamilyTree.displayName = 'FamilyTree';

export default FamilyTree;
