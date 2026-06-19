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

const PersonNode = ({ data }) => {
    const getGenderColor = (gender) => {
        switch (gender) {
            case 'male':
                return 'bg-blue-100 border-blue-400';
            case 'female':
                return 'bg-pink-100 border-pink-400';
            case 'other':
                return 'bg-purple-100 border-purple-400';
            default:
                return 'bg-gray-100 border-gray-400';
        }
    };

    const getGenderIcon = (gender) => {
        switch (gender) {
            case 'male':
                return '♂';
            case 'female':
                return '♀';
            case 'other':
                return '⚧';
            default:
                return '?';
        }
    };

    const isRoot = !data.parent_id;

    return (
        <div
            className={`px-4 py-3 rounded-lg shadow-lg border-2 cursor-pointer transition-all hover:shadow-xl ${isRoot ? 'border-yellow-400 ring-2 ring-yellow-300' : getGenderColor(data.gender)}`}
            onClick={data.onClick}
        >
            {!isRoot && (
                <Handle
                    id="parent"
                    type="target"
                    position={Position.Top}
                    className="w-2 h-2 bg-gray-500"
                />
            )}

            <Handle
                id="children"
                type="source"
                position={Position.Bottom}
                className="w-2 h-2 bg-gray-500"
            />

            <div className={`${getGenderColor(data.gender)} rounded-t-lg -mx-4 -mt-3 px-4 py-2 mb-2`}>
                <div className="flex items-center gap-2">
                    <span className="text-2xl">{getGenderIcon(data.gender)}</span>
                    <span className="font-bold text-sm">{data.label}</span>
                </div>
            </div>
            {isRoot && (
                <div className="flex justify-center">
                    <span className="bg-yellow-400 text-yellow-900 text-xs px-2 py-0.5 rounded-full font-semibold">
                        RAÍZ
                    </span>
                </div>
            )}
            {data.childrenCount > 0 && (
                <div className="text-xs text-gray-600 mt-1 text-center">
                    {data.childrenCount} hijo{data.childrenCount !== 1 ? 's' : ''}
                </div>
            )}
        </div>
    );
};

const nodeTypes = {
    person: PersonNode,
};

const FamilyTree = forwardRef(({ persons, onPersonClick }, ref) => {
    const wrapperRef = useRef(null);
    const [reactFlowInstance, setReactFlowInstance] = useState(null);

    const calculateTreeLayout = useCallback((treePersons) => {
        const nodes = [];
        const edges = [];

        const getGeneration = (personId, visited = new Set()) => {
            if (visited.has(personId)) return 0;
            visited.add(personId);

            const person = treePersons.find((candidate) => candidate.id === personId);
            if (!person || !person.parent_id) return 0;

            return 1 + getGeneration(person.parent_id, visited);
        };

        const personsWithGeneration = treePersons.map((person) => ({
            ...person,
            generation: getGeneration(person.id),
        }));

        const generations = {};
        personsWithGeneration.forEach((person) => {
            if (!generations[person.generation]) {
                generations[person.generation] = [];
            }
            generations[person.generation].push(person);
        });

        const horizontalSpacing = 250;
        const verticalSpacing = 150;

        Object.keys(generations).forEach((gen) => {
            const genNumber = parseInt(gen, 10);
            const personsInGen = generations[gen];
            const genWidth = personsInGen.length * horizontalSpacing;
            const startX = -genWidth / 2;

            personsInGen.forEach((person, index) => {
                const x = startX + (index * horizontalSpacing) + horizontalSpacing / 2;
                const y = genNumber * verticalSpacing;

                nodes.push({
                    id: person.id.toString(),
                    type: 'person',
                    position: { x, y },
                    data: {
                        label: person.name,
                        gender: person.gender,
                        parent_id: person.parent_id,
                        childrenCount: person.children_ids.length,
                        onClick: () => onPersonClick(person),
                    },
                });

                if (person.parent_id) {
                    edges.push({
                        id: `edge${person.parent_id}-${person.id}`,
                        source: person.parent_id.toString(),
                        target: person.id.toString(),
                        sourceHandle: 'children',
                        targetHandle: 'parent',
                        type: 'default',
                        animated: false,
                        style: { stroke: '#94a3b8', strokeWidth: 2 },
                    });
                }
            });
        });

        return { nodes, edges };
    }, [onPersonClick]);

    const { nodes: layoutNodes, edges: layoutEdges } = useMemo(
        () => calculateTreeLayout(persons),
        [persons, calculateTreeLayout]
    );

    const [nodes, setNodes, onNodesChange] = useNodesState(layoutNodes);
    const [edges, setEdges, onEdgesChange] = useEdgesState(layoutEdges);

    useEffect(() => {
        const { nodes: newNodes, edges: newEdges } = calculateTreeLayout(persons);
        setNodes(newNodes);
        setEdges(newEdges);
    }, [persons, calculateTreeLayout, setNodes, setEdges]);

    useImperativeHandle(ref, () => ({
        async exportAsPdf(fileName = 'family-tree.pdf') {
            if (!wrapperRef.current || nodes.length === 0) {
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
        <div ref={wrapperRef} className="w-full h-[calc(100vh-200px)] bg-gray-50 rounded-lg border-2 border-gray-200">
            <ReactFlow
                nodes={nodes}
                edges={edges}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                nodeTypes={nodeTypes}
                onInit={setReactFlowInstance}
                fitView
                minZoom={0.1}
                maxZoom={2}
                defaultViewport={{ x: 0, y: 0, zoom: 0.8 }}
                attributionPosition="bottom-left"
            >
                <Background color="#e5e7eb" gap={16} />
                <Controls
                    showInteractive={false}
                    className="bg-white border-2 border-gray-300 rounded-lg shadow-lg"
                />
                <MiniMap
                    nodeColor={(node) => {
                        const gender = node.data.gender;
                        switch (gender) {
                            case 'male':
                                return '#93c5fd';
                            case 'female':
                                return '#fbcfe8';
                            case 'other':
                                return '#d8b4fe';
                            default:
                                return '#d1d5db';
                        }
                    }}
                    maskColor="rgba(0, 0, 0, 0.1)"
                    className="bg-white border-2 border-gray-300 rounded-lg shadow-lg"
                />
            </ReactFlow>
        </div>
    );
});

FamilyTree.displayName = 'FamilyTree';

export default FamilyTree;
