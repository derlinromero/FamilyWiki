import {
    forwardRef,
    useCallback,
    useEffect,
    useImperativeHandle,
    useMemo,
    useRef,
    useState,
} from 'react';
import { flushSync } from 'react-dom';
import {
    Background,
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
import { formatPersonMetadata, getGenerationStyles } from './familyTreeDisplay';
import { PUBLIC_ATTRIBUTION_TEXT } from './PublicAttribution';
import { getInitials } from '../utils/photos';

const EXPORT_IMAGE_PLACEHOLDER = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
const EXPORT_EDGE_STROKE = '#d1d5db';
const EXPORT_EDGE_STROKE_WIDTH = 2;
export const PDF_EXPORT_IMAGE_ERROR_MESSAGE = 'No se pudo exportar el PDF porque una o más fotos no pudieron prepararse para la exportación.';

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
                                crossOrigin="anonymous"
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
    } else if (data.role === 'family-child' && data.siblingCount > 1) {
        const verticalGap = Math.max(targetY - sourceY, 0);
        const preferredBarY = sourceY + Math.max(34, Math.min(verticalGap / 2, 76));
        const barY = verticalGap > 24
            ? Math.min(preferredBarY, targetY - 18)
            : sourceY + verticalGap / 2;
        const minX = targetX + (data.familyMinOffsetX ?? 0);
        const maxX = targetX + (data.familyMaxOffsetX ?? 0);
        const jointOverlap = 2;
        const familyBarPath = data.drawFamilyBar
            ? [
                `M ${sourceX} ${sourceY}`,
                `V ${barY}`,
                `H ${minX}`,
                `H ${maxX}`,
                `M ${targetX} ${barY - jointOverlap}`,
                `V ${barY}`,
            ].join(' ')
            : '';

        edgePath = [
            familyBarPath,
            `M ${targetX} ${barY}`,
            `V ${targetY}`,
        ].filter(Boolean).join(' ');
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
        <path
            id={id}
            d={edgePath}
            fill="none"
            stroke={style.stroke || '#64748b'}
            strokeWidth={style.strokeWidth || 2}
            strokeLinecap="butt"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            className="react-flow__edge-path"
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

const getEscapedNodeSelector = (nodeId) => {
    const escapedNodeId = typeof CSS !== 'undefined' && CSS.escape
        ? CSS.escape(nodeId)
        : nodeId.replace(/"/g, '\\"');
    return `.react-flow__node[data-id="${escapedNodeId}"]`;
};

const getNodeBox = (viewportElement, node) => {
    const nodeElement = viewportElement.querySelector(getEscapedNodeSelector(node.id));
    const width = nodeElement?.offsetWidth || node.data?.width || 1;
    const height = nodeElement?.offsetHeight || 1;
    return {
        x: node.position.x,
        y: node.position.y,
        width,
        height,
        centerX: node.position.x + width / 2,
        centerY: node.position.y + height / 2,
    };
};

const getExportEdgePoint = (box, handle, fallbackRole) => {
    if (fallbackRole === 'union') {
        if (handle === 'parents') return { x: box.centerX, y: box.y };
        if (handle === 'children') return { x: box.centerX, y: box.y + box.height };
        return { x: box.centerX, y: box.centerY };
    }
    if (handle === 'parents') return { x: box.centerX, y: box.y };
    if (handle === 'children') return { x: box.centerX, y: box.y + box.height };
    if (handle === 'spouse-left') return { x: box.x, y: box.centerY };
    if (handle === 'spouse-right') return { x: box.x + box.width, y: box.centerY };
    return { x: box.centerX, y: box.centerY };
};

const buildExportEdgePath = (edge, sourcePoint, targetPoint) => {
    if (edge.data?.role === 'partner') {
        return [
            `M ${sourcePoint.x} ${sourcePoint.y}`,
            `H ${targetPoint.x}`,
            `V ${targetPoint.y}`,
        ].join(' ');
    }

    if (edge.data?.role === 'family-child' && edge.data.siblingCount > 1) {
        const verticalGap = Math.max(targetPoint.y - sourcePoint.y, 0);
        const preferredBarY = sourcePoint.y + Math.max(34, Math.min(verticalGap / 2, 76));
        const barY = verticalGap > 24
            ? Math.min(preferredBarY, targetPoint.y - 18)
            : sourcePoint.y + verticalGap / 2;
        const minX = targetPoint.x + (edge.data.familyMinOffsetX ?? 0);
        const maxX = targetPoint.x + (edge.data.familyMaxOffsetX ?? 0);
        const jointOverlap = 2;
        const familyBarPath = edge.data.drawFamilyBar
            ? [
                `M ${sourcePoint.x} ${sourcePoint.y}`,
                `V ${barY}`,
                `H ${minX}`,
                `H ${maxX}`,
                `M ${targetPoint.x} ${barY - jointOverlap}`,
                `V ${barY}`,
            ].join(' ')
            : '';

        return [
            familyBarPath,
            `M ${targetPoint.x} ${barY}`,
            `V ${targetPoint.y}`,
        ].filter(Boolean).join(' ');
    }

    const verticalGap = Math.max(targetPoint.y - sourcePoint.y, 0);
    const preferredMidY = sourcePoint.y + Math.max(44, Math.min(verticalGap / 2, 96));
    const targetClearance = 18;
    const midY = verticalGap > targetClearance
        ? Math.min(preferredMidY, targetPoint.y - targetClearance)
        : sourcePoint.y + verticalGap / 2;

    return [
        `M ${sourcePoint.x} ${sourcePoint.y}`,
        `V ${midY}`,
        `H ${targetPoint.x}`,
        `V ${targetPoint.y}`,
    ].join(' ');
};

const createExportEdgesLayer = (viewportElement, exportNodes, exportEdges) => {
    const nodesById = Object.fromEntries(exportNodes.map((node) => [node.id, node]));
    const boxesById = Object.fromEntries(
        exportNodes.map((node) => [node.id, getNodeBox(viewportElement, node)])
    );
    const svgNamespace = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNamespace, 'svg');
    svg.setAttribute('class', 'family-tree-export-edges');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('width', '1');
    svg.setAttribute('height', '1');
    svg.style.position = 'absolute';
    svg.style.left = '0';
    svg.style.top = '0';
    svg.style.overflow = 'visible';
    svg.style.pointerEvents = 'none';
    svg.style.zIndex = '0';

    exportEdges.forEach((edge) => {
        const sourceNode = nodesById[edge.source];
        const targetNode = nodesById[edge.target];
        const sourceBox = boxesById[edge.source];
        const targetBox = boxesById[edge.target];
        if (!sourceNode || !targetNode || !sourceBox || !targetBox) return;

        const sourcePoint = getExportEdgePoint(sourceBox, edge.sourceHandle, sourceNode.type);
        const targetPoint = getExportEdgePoint(targetBox, edge.targetHandle, targetNode.type);
        const path = document.createElementNS(svgNamespace, 'path');
        path.setAttribute('d', buildExportEdgePath(edge, sourcePoint, targetPoint));
        path.setAttribute('fill', 'none');
        path.setAttribute('stroke', EXPORT_EDGE_STROKE);
        path.setAttribute('stroke-width', EXPORT_EDGE_STROKE_WIDTH.toString());
        path.setAttribute('stroke-linecap', 'round');
        path.setAttribute('stroke-linejoin', 'round');
        path.setAttribute('vector-effect', 'non-scaling-stroke');
        svg.appendChild(path);
    });

    viewportElement.insertBefore(svg, viewportElement.firstChild);
    return svg;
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
    fullscreenOverlay = null,
    className = 'h-full',
}, ref) => {
    const wrapperRef = useRef(null);
    const [reactFlowInstance, setReactFlowInstance] = useState(null);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [isExporting, setIsExporting] = useState(false);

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

    const exportNodes = useMemo(() => (
        isExporting
            ? nodes.map((node) => (
                node.type === 'person'
                    ? {
                        ...node,
                        data: {
                            ...node.data,
                            onAddChild: null,
                        },
                    }
                    : node
            ))
            : nodes
    ), [isExporting, nodes]);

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

            let dataUrl;
            let exportEdgesLayer = null;
            try {
                flushSync(() => {
                    setIsExporting(true);
                });
                await new Promise((resolve) => window.requestAnimationFrame(resolve));
                exportEdgesLayer = createExportEdgesLayer(viewportElement, exportNodes, edges);

                dataUrl = await toPng(viewportElement, {
                    backgroundColor: '#f9fafb',
                    width,
                    height,
                    pixelRatio: 2,
                    cacheBust: true,
                    includeQueryParams: true,
                    imagePlaceholder: EXPORT_IMAGE_PLACEHOLDER,
                    style: {
                        width: `${width}px`,
                        height: `${height}px`,
                        transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`,
                        transformOrigin: '0 0',
                    },
                });
            } catch (error) {
                throw new Error(PDF_EXPORT_IMAGE_ERROR_MESSAGE, { cause: error });
            } finally {
                exportEdgesLayer?.remove();
                flushSync(() => {
                    setIsExporting(false);
                });
            }

            const orientation = width >= height ? 'landscape' : 'portrait';
            const pdf = new jsPDF({
                orientation,
                unit: 'px',
                format: [width, height],
                compress: true,
            });

            pdf.addImage(dataUrl, 'PNG', 0, 0, width, height, undefined, 'FAST');
            const attributionFontSize = Math.max(20, Math.min(36, Math.round(width / 180)));
            pdf.setTextColor(71, 85, 105);
            pdf.setFontSize(attributionFontSize);
            pdf.text(PUBLIC_ATTRIBUTION_TEXT, width - 40, 48, { align: 'right' });
            pdf.save(fileName);
        },
    }), [edges, exportNodes, nodes, reactFlowInstance]);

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
            {isFullscreen && fullscreenOverlay && (
                <div className="pointer-events-none absolute inset-0 z-20">
                    {fullscreenOverlay}
                </div>
            )}
            <ReactFlow
                nodes={exportNodes}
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
                {showControls && !isExporting && (
                    <Controls
                        showInteractive={false}
                        className="bg-white border-2 border-gray-300 rounded-lg shadow-lg"
                    />
                )}
                {showMiniMap && !isExporting && (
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
