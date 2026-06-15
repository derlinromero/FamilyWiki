import { useCallback, useMemo } from "react";
import { ReactFlow, Controls, Background, MiniMap, useNodesState, useEdgesState, Handle, Position } from '@xyflow/react';
import '@xyflow/react/dist/style.css';

// Componente personalizado para cada nodo (persona)
const PersonNode = ({ data }) => {
    const getGenderColor = (gender) => {
        switch (gender) {
            case 'male': return 'bg-blue-100 border-blue-400';
            case 'female': return 'bg-pink-100 border-pink-400';
            case 'other': return 'bg-purple-100 border-purple-400';
            default: return 'bg-gray-100 border-gray-400';
        }
    };

    const getGenderIcon = (gender) => {
        switch (gender) {
            case 'male': return '♂';
            case 'female': return '♀';
            case 'other': return '⚧';
            default: return '?';
        }
    };

    const isRoot = !data.parent_id;

    return (
        <div className={`px-4 py-3 rounded-lg shadow-lg border-2 cursor-pointer transition-all hover:shadow-xl ${isRoot ? 'border-yellow-400 ring-2 ring-yellow-300' : getGenderColor(data.gender)}`}
        onClick={data.onClick}
        >
            {/* Handle para PADRE (entrada) */}
            {!isRoot && (
                <Handle
                    id="parent"
                    type="target"
                    position={Position.Top}
                    className="w-2 h-2 bg-gray-500"
                />
            )}

            {/* Handle para HIJOS (salida) */}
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

// Tipos de nodos personalizados
const nodeTypes = {
    person: PersonNode,
};

const FamilyTree = ({ persons, onPersonClick }) => {
    // Función para calcular posiciones automáticas en el árbol
    const calculateTreeLayout = useCallback((persons) => {
        const nodes = [];
        const edges = [];

        // Agrupar personas por generación (nivel)
        const getGeneration = (personId, visited = new Set()) => {
            if (visited.has(personId)) return 0; // Evitar bucles
            visited.add(personId);

            const person = persons.find(p => p.id === personId);
            if (!person || !person.parent_id) return 0;

            return 1 + getGeneration(person.parent_id, visited);
        };
        
        // Calcular generación para cada persona
        const personsWithGeneration = persons.map(person => ({
            ...person,
            generation: getGeneration(person.id)
        }));

        // Agrupar por generación
        const generations = {};
        personsWithGeneration.forEach(person => {
            if (!generations[person.generation]) {
                generations[person.generation] = [];
            }
            generations[person.generation].push(person);
        });

        // Crear nodos con posiciones
        const horizontalSpacing = 250;
        const verticalSpacing = 150;

        Object.keys(generations).forEach(gen => {
            const genNumber = parseInt(gen);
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

                // Crear edges (conexiones) de padre a hijo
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

    // Actualizar nodos cuando cambien las personas
    useMemo(() => {
        const { nodes: newNodes, edges: newEdges } = calculateTreeLayout(persons);
        setNodes(newNodes);
        setEdges(newEdges);
    }, [persons, calculateTreeLayout, setNodes, setEdges]);

    return (
        <div className="w-full h-[calc(100vh-200px)] bg-gray-50 rounded-lg border-2 border-gray-200">
            <ReactFlow
                nodes={nodes}
                edges={edges}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                nodeTypes={nodeTypes}
                fitView
                minZoom={0.1}
                maxZoom={2}
                defaultViewport={{ x:0, y:0, zoom: 0.8 }}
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
                            case 'male': return '#93c5fd';
                            case 'female': return '#fbcfe8';
                            case 'other': return '#d8b4fe';
                            default: return '#d1d5db';
                        }
                    }}
                    maskColor="rgba(0, 0, 0, 0.1)"
                    className="bg-white border-2 border-gray-300 rounded-lg shadow-lg"
                />
            </ReactFlow>
        </div>
    );
};

export default FamilyTree