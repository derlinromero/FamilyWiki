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
                icon: '♂',
            };
        case 'female':
            return {
                icon: '♀',
            };
        default:
            return {
                icon: '?',
            };
    }
};

const generationPalette = [
    {
        card: 'bg-sky-50 border-sky-300',
        header: 'bg-sky-100',
        minimap: '#bae6fd',
    },
    {
        card: 'bg-emerald-50 border-emerald-300',
        header: 'bg-emerald-100',
        minimap: '#a7f3d0',
    },
    {
        card: 'bg-violet-50 border-violet-300',
        header: 'bg-violet-100',
        minimap: '#ddd6fe',
    },
    {
        card: 'bg-rose-50 border-rose-300',
        header: 'bg-rose-100',
        minimap: '#fecdd3',
    },
    {
        card: 'bg-orange-50 border-orange-300',
        header: 'bg-orange-100',
        minimap: '#fed7aa',
    },
    {
        card: 'bg-slate-50 border-slate-300',
        header: 'bg-slate-100',
        minimap: '#cbd5e1',
    },
    {
        card: 'bg-indigo-50 border-indigo-300',
        header: 'bg-indigo-100',
        minimap: '#c7d2fe',
    },
];

export const getGenerationStyles = (generation = 0, isFounder = false) => {
    if (isFounder || generation === 0) {
        return {
            card: 'border-amber-400 ring-2 ring-amber-300 bg-amber-50',
            header: 'bg-amber-100',
            minimap: '#fcd34d',
        };
    }

    const paletteIndex = (Math.max(generation, 1) - 1) % generationPalette.length;
    return generationPalette[paletteIndex];
};

export const formatPersonMetadata = ({ birthDate, genderIcon }) => {
    const metadata = [];

    if (birthDate) {
        metadata.push(formatCompactBirthDate(birthDate));
    }

    if (genderIcon && genderIcon !== '?') {
        metadata.push(genderIcon);
    }

    return metadata.join(' · ');
};

const PersonNode = ({ data }) => {
    const genderStyles = getGenderStyles(data.gender);
    const generationStyles = getGenerationStyles(data.generation, data.isFounder);
    const metadata = formatPersonMetadata({
        birthDate: data.birth_date,
        genderIcon: genderStyles.icon,
    });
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
            className={`min-w-44 rounded-lg shadow-lg border-2 cursor-pointer transition-all hover:shadow-xl ${generationStyles.card}`}
            style={{ width: data.width }}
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

            <div className={`${generationStyles.header} rounded-t-md px-3 py-2`}>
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
                                {getInitials(data.label) || genderStyles.icon}
                            </div>
                        )}
                    </div>
                    <span
                        className="font-bold text-sm text-gray-900 break-words"
                        style={{ overflowWrap: 'anywhere' }}
                        title={data.label}
                    >
                        {data.label}
                    </span>
                </div>
            </div>

            <div className="px-3 py-2 space-y-1 text-center">
                {metadata && (
                    <div className="text-xs text-gray-600">{metadata}</div>
                )}
                {data.childrenCount > 0 && (
                    <div className="text-xs text-gray-600">
                        {data.childrenCount} hijo{data.childrenCount !== 1 ? 's' : ''}
                    </div>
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
    showFullscreenControl = false,
    className = 'h-full',
}, ref) => {
    const wrapperRef = useRef(null);
    const [reactFlowInstance, setReactFlowInstance] = useState(null);
    const [isFullscreen, setIsFullscreen] = useState(false);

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

    useEffect(() => {
        if (!showFullscreenControl || typeof document === 'undefined') {
            return undefined;
        }

        const handleFullscreenChange = () => {
            setIsFullscreen(document.fullscreenElement === wrapperRef.current);
            window.requestAnimationFrame(() => fitTree(200));
        };

        document.addEventListener('fullscreenchange', handleFullscreenChange);

        return () => {
            document.removeEventListener('fullscreenchange', handleFullscreenChange);
        };
    }, [fitTree, showFullscreenControl]);

    const handleToggleFullscreen = useCallback(async () => {
        const wrapperElement = wrapperRef.current;
        if (!wrapperElement || typeof document === 'undefined') return;

        if (document.fullscreenElement === wrapperElement) {
            await document.exitFullscreen();
            return;
        }

        if (wrapperElement.requestFullscreen) {
            await wrapperElement.requestFullscreen();
        }
    }, []);

    const canUseFullscreen = typeof document !== 'undefined'
        && typeof document.createElement === 'function'
        && Boolean(document.createElement('div').requestFullscreen);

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
        <div
            ref={wrapperRef}
            className={`relative w-full overflow-hidden rounded-lg border border-stone-200 bg-stone-50 ${className} ${isFullscreen ? 'h-screen rounded-none border-0' : ''}`}
        >
            {showFullscreenControl && canUseFullscreen && (
                <button
                    type="button"
                    onClick={handleToggleFullscreen}
                    className="absolute right-3 top-3 z-10 rounded-md border border-stone-300 bg-white/95 px-3 py-2 text-sm font-medium text-stone-800 shadow-sm transition hover:bg-stone-100 focus:outline-none focus:ring-2 focus:ring-stone-500 focus:ring-offset-2"
                >
                    {isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
                </button>
            )}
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
                                : getGenerationStyles(node.data.generation, node.data.isFounder).minimap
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
