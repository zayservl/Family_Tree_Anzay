import React, { useState, useEffect, useCallback, useRef } from 'react'
import {
  ReactFlow,
  MiniMap,
  Controls,
  Background,
  useNodesState,
  useEdgesState,
  addEdge,
  Handle,
  Position,
  MarkerType,
  BackgroundVariant,
  Panel,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import './App.css'
import { FamilyTreeProvider, useFamilyTree, generateId, loadNodesFromStorage, saveNodesToStorage, loadEdgesFromStorage, saveEdgesToStorage, serializePersonToMd, downloadPersonAsMd, parseMdToPerson } from './context/FamilyTreeContext'
import { getLayoutedElements } from './utils/layoutUtils'
import MarriageNode from './components/MarriageNode'

// Generate initials from name
const getInitials = (name) => {
  return name.split(' ').map(p => p[0]).join('').substring(0, 2).toUpperCase()
}

// Gender emoji
const getGenderEmoji = (gender) => gender === 'female' ? '♀' : '♂'

// Context Menu Component
function ContextMenu({ x, y, person, onAddChild, onAddSpouse, onEdit, onDelete, onClose }) {
  useEffect(() => {
    const handleClick = () => onClose()
    window.addEventListener('click', handleClick)
    return () => window.removeEventListener('click', handleClick)
  }, [onClose])

  return (
    <div className="context-menu" style={{ left: x, top: y }} onClick={e => e.stopPropagation()}>
      <div className="context-menu-item" onClick={() => { onEdit(person.id); onClose() }}>
        ✏️ Редактировать
      </div>
      <div className="context-menu-item" onClick={() => { onAddChild(person.id); onClose() }}>
        👶 Добавить ребёнка
      </div>
      <div className="context-menu-item" onClick={() => { onAddSpouse(person.id); onClose() }}>
        ⚭ Добавить супруга(у)
      </div>
      <div className="context-menu-divider" />
      <div className="context-menu-item danger" onClick={() => { onDelete(person.id); onClose() }}>
        🗑️ Удалить
      </div>
    </div>
  )
}

// Person Node Component
function PersonNode({ data, selected }) {
  const { person, onEdit, onAddChild, onAddSpouse, onDelete, onContextMenu, searchQuery, onInlineNameSave } = data
  const isHighlighted = searchQuery && person.full_name.toLowerCase().includes(searchQuery.toLowerCase())
  
  // Inline editing state
  const [isEditing, setIsEditing] = useState(false)
  const [editValue, setEditValue] = useState(person.full_name)
  const inputRef = useRef(null)

  const handleDoubleClick = (e) => {
    e.stopPropagation()
    setIsEditing(true)
    setEditValue(person.full_name)
    setTimeout(() => inputRef.current?.focus(), 0)
  }

  const handleSave = () => {
    if (editValue.trim() && editValue !== person.full_name) {
      onInlineNameSave(person.id, editValue.trim())
    }
    setIsEditing(false)
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      handleSave()
    } else if (e.key === 'Escape') {
      setIsEditing(false)
      setEditValue(person.full_name)
    }
  }

  return (
    <div
      className={`person-node ${selected ? 'selected' : ''} ${isHighlighted ? 'highlighted' : ''}`}
      onContextMenu={(e) => { e.preventDefault(); onContextMenu(e, person) }}
    >
      <Handle type="target" position={Position.Top} className="handle" />

      <div className="node-inner" onClick={() => !isEditing && onEdit(person)}>
        <div className="node-photo">
          {person.photo_main ? (
            <img src={person.photo_main} alt={person.full_name} />
          ) : (
            <div className="initials">{getInitials(person.full_name)}</div>
          )}
        </div>
        <div className="node-info">
          {isEditing ? (
            <input
              ref={inputRef}
              type="text"
              className="node-name-input"
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              onBlur={handleSave}
              onKeyDown={handleKeyDown}
              onClick={(e) => e.stopPropagation()}
            />
          ) : (
            <div className="node-name" onDoubleClick={handleDoubleClick} title="Двойной клик для редактирования">
              {person.full_name}
            </div>
          )}
          <div className="node-dates">
            {person.birth_date || '?'} — {person.death_date || 'н.в.'}
          </div>
          <div className="node-gender">{getGenderEmoji(person.gender)}</div>
        </div>
      </div>

      <div className="node-actions">
        <button className="action-btn" onClick={(e) => { e.stopPropagation(); onAddChild(person.id); }} title="Добавить ребёнка">+c</button>
        <button className="action-btn" onClick={(e) => { e.stopPropagation(); onAddSpouse(person.id); }} title="Добавить супруга">+s</button>
        <button className="action-btn delete" onClick={(e) => { e.stopPropagation(); onDelete(person.id); }} title="Удалить">✕</button>
      </div>

      <Handle type="source" position={Position.Bottom} className="handle" />
    </div>
  )
}

const nodeTypes = {
  person: PersonNode,
  marriage: MarriageNode,
}

// Show toast hook
function useToast() {
  const [toast, setToast] = useState(null)

  const showToast = useCallback((message, type = 'info') => {
    setToast({ message, type })
    setTimeout(() => setToast(null), 3000)
  }, [])

  return { toast, showToast }
}

function AppContent() {
  const { personsDb, loadPersons, savePerson, deletePerson, linkSpouse, markDivorce, createMarriageNode, getMarriagesForPerson, isSaving, lastSaveTime, fsStatus, directoryHandle } = useFamilyTree()
  const [selectedId, setSelectedId] = useState(null)
  const [modalOpen, setModalOpen] = useState(null)
  const { toast, showToast } = useToast()
  const reactFlowWrapper = useRef(null)
  const [reactFlowInstance, setReactFlowInstance] = useState(null)

  // Context menu state
  const [contextMenu, setContextMenu] = useState(null)

  // Search state
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [nodes, setNodes, onNodesChange] = useNodesState([])
  const [edges, setEdges, onEdgesChange] = useEdgesState([])

  // Convert persons to nodes
  const personsToNodes = useCallback((personsMap, forceRegenerate = false) => {
    const savedNodes = !forceRegenerate ? loadNodesFromStorage() : null
    if (savedNodes && savedNodes.length > 0) {
      // Filter saved nodes to only include those that exist in personsDb
      const validNodes = savedNodes.filter(n => personsMap[n.data?.person?.id])
      if (validNodes.length > 0) {
        return validNodes.map(n => ({
          ...n,
          type: 'person',
          data: {
            ...n.data,
            person: personsMap[n.data?.person?.id] || n.data.person,
            searchQuery
          }
        }))
      }
    }

    const nodes = []
    const roots = Object.values(personsMap).filter(p => {
      if (!p.relationships) return true
      return !p.relationships.father && !p.relationships.mother
    })

    let yOffset = 0
    roots.forEach((root, ri) => {
      nodes.push({
        id: root.id,
        type: 'person',
        position: { x: 400, y: yOffset },
        data: { person: root, searchQuery }
      })

      const children = (root.relationships?.children || []).map(id => personsMap[id]).filter(Boolean)
      children.forEach((child, ci) => {
        nodes.push({
          id: child.id,
          type: 'person',
          position: { x: 200 + ci * 180, y: yOffset + 180 },
          data: { person: child, searchQuery }
        })
      })
      yOffset += 400
    })

    return nodes
  }, [searchQuery])

  // Convert persons to edges (generates edges for spouse relationships with marriage nodes)
  const personsToEdges = useCallback((personsMap) => {
    const edges = []
    const edgeIds = new Set() // Track to avoid duplicates

    const addEdgeIfNotExists = (edge) => {
      if (!edgeIds.has(edge.id)) {
        edges.push(edge)
        edgeIds.add(edge.id)
      }
    }

    Object.values(personsMap).forEach(person => {
      if (!person.relationships) return

      // Parent-child edges (father)
      if (person.relationships.father?.id) {
        addEdgeIfNotExists({
          id: `e-${person.relationships.father.id}-${person.id}`,
          source: person.relationships.father.id,
          target: person.id,
          type: 'smoothstep',
          markerEnd: { type: MarkerType.ArrowClosed },
          style: { stroke: '#8b949e' }
        })
      }

      // Parent-child edges (mother)
      if (person.relationships.mother?.id) {
        addEdgeIfNotExists({
          id: `e-${person.relationships.mother.id}-${person.id}`,
          source: person.relationships.mother.id,
          target: person.id,
          type: 'smoothstep',
          markerEnd: { type: MarkerType.ArrowClosed },
          style: { stroke: '#8b949e' }
        })
      }

      // Spouse edges with marriage nodes
      if (person.relationships.spouse?.length > 0) {
        person.relationships.spouse.forEach(s => {
          const marriageId = `marriage-${person.id}-${s.id}`
          const style = s.divorced
            ? { stroke: '#d29922', strokeDasharray: '5,5' }
            : { stroke: '#d29922' }

          // Edge from person to marriage node
          addEdgeIfNotExists({
            id: `e-spouse-${person.id}-${marriageId}`,
            source: person.id,
            target: marriageId,
            type: 'straight',
            style,
          })

          // Edge from spouse to marriage node
          addEdgeIfNotExists({
            id: `e-spouse-${s.id}-${marriageId}`,
            source: s.id,
            target: marriageId,
            type: 'straight',
            style,
          })
        })
      }
    })

    return edges
  }, [])

  // Get marriage nodes for React Flow (only creates nodes not already in the flow)
  const getMarriageNodes = useCallback((personsMap, existingNodes) => {
    const marriageNodesMap = {}
    const existingMarriageIds = new Set(existingNodes.filter(n => n.type === 'marriage').map(n => n.id))

    // Build position map from person nodes
    const positionMap = {}
    existingNodes.forEach(pn => {
      if (pn.type === 'person') {
        positionMap[pn.id] = pn.position
      }
    })

    // Create marriage nodes for each spouse relationship (only if not already in flow)
    Object.values(personsMap).forEach(person => {
      if (!person.relationships?.spouse?.length) return

      person.relationships.spouse.forEach(s => {
        const marriageId = `marriage-${person.id}-${s.id}`

        // Skip if already exists in flow
        if (existingMarriageIds.has(marriageId)) return
        if (marriageNodesMap[marriageId]) return

        const personPos = positionMap[person.id] || { x: 300, y: 100 }
        const spousePos = positionMap[s.id] || { x: 550, y: 100 }

        marriageNodesMap[marriageId] = {
          id: marriageId,
          type: 'marriage',
          position: {
            x: (personPos.x + spousePos.x) / 2,
            y: personPos.y + 40
          },
          data: {
            marriage: {
              id: marriageId,
              spouse1Id: person.id,
              spouse2Id: s.id,
              marriedDate: s.married_date || '',
              divorced: s.divorced || false,
              divorceDate: s.divorce_date || null
            }
          }
        }
      })
    })

    return Object.values(marriageNodesMap)
  }, [])

  // Handlers
  const handleAddChild = useCallback((parentId) => {
    setSelectedId(parentId)
    setModalOpen('add-child')
  }, [])

  const handleAddSpouse = useCallback((personId) => {
    setSelectedId(personId)
    setModalOpen('add-spouse')
  }, [])

  const handleEdit = useCallback((person) => {
    setSelectedId(person.id)
    setModalOpen('edit')
  }, [])

  const handleDelete = useCallback((id) => {
    if (confirm('Удалить этого человека?')) {
      deletePerson(id)
      setSelectedId(null)
      setNodes(nds => nds.filter(n => n.id !== id))
      setEdges(eds => eds.filter(e => e.source !== id && e.target !== id))
      showToast('Удалено', 'info')
    }
  }, [deletePerson, setNodes, setEdges, showToast])

  const handleContextMenu = useCallback((event, person) => {
    event.preventDefault()
    setContextMenu({
      x: event.clientX,
      y: event.clientY,
      person
    })
  }, [])

  // Inline name edit handler
  const handleInlineNameSave = useCallback((id, newName) => {
    try {
      const stored = localStorage.getItem('family_tree_anzay_v2')
      const db = stored ? JSON.parse(stored) : {}
      const person = db[id]
      if (person) {
        savePerson({ ...person, full_name: newName })
        showToast('Имя сохранено', 'success')
      }
    } catch (e) {}
  }, [savePerson, showToast])

  // Create new person
  const createPerson = useCallback((data) => {
    const id = generateId()
    const person = {
      id,
      full_name: data.full_name || 'Новый родственник',
      gender: data.gender || 'male',
      birth_date: data.birth_date || '',
      death_date: null,
      photo_main: null,
      photos: [],
      description: data.description || '',
      comments: [],
      relationships: {
        spouse: [],
        father: null,
        mother: null,
        children: []
      },
      ...data
    }

    if (data.parentId) {
      const parent = personsDb[data.parentId]
      if (parent) {
        if (!parent.relationships.children) parent.relationships.children = []
        parent.relationships.children.push(id)

        if (!person.relationships) person.relationships = {}
        if (data.parentGender === 'male') {
          person.relationships.father = { id: data.parentId }
        } else {
          person.relationships.mother = { id: data.parentId }
        }

        if (parent.relationships.spouse?.length > 0) {
          const spouseId = parent.relationships.spouse[0].id
          const spouse = personsDb[spouseId]
          if (spouse && !data.parentOtherParentId) {
            if (spouse.gender === 'male' && !person.relationships.father) {
              person.relationships.father = { id: spouseId }
            } else if (spouse.gender === 'female' && !person.relationships.mother) {
              person.relationships.mother = { id: spouseId }
            }
          }
        }

        savePerson(parent)
      }
    }

    savePerson(person)
    console.log('[DEBUG] Saved person:', person.full_name, 'id:', person.id)
    downloadPersonAsMd(person)
    return person
  }, [personsDb, savePerson])

  // Add node to React Flow
  const addNode = useCallback((person, position, nodeData = {}) => {
    console.log('[DEBUG] addNode called for:', person.full_name, 'at position:', position)
    const newNode = {
      id: person.id,
      type: 'person',
      position: position || { x: Math.random() * 400 + 100, y: Math.random() * 300 + 100 },
      data: {
        person,
        onEdit: handleEdit,
        onAddChild: handleAddChild,
        onAddSpouse: handleAddSpouse,
        onDelete: handleDelete,
        onContextMenu: handleContextMenu,
        onInlineNameSave: handleInlineNameSave,
        searchQuery,
        ...nodeData
      }
    }
    setNodes(nds => {
      const exists = nds.find(n => n.id === person.id)
      if (exists) {
        console.log('[DEBUG] Node already exists, updating')
        return nds.map(n => n.id === person.id ? { ...n, data: { ...n.data, person } } : n)
      }
      console.log('[DEBUG] Adding new node, total nodes will be:', nds.length + 1)
      return [...nds, newNode]
    })
  }, [setNodes, handleEdit, handleAddChild, handleAddSpouse, handleDelete, handleContextMenu, handleInlineNameSave, searchQuery])

  // Add edge
  const addEdgeConnection = useCallback((connection) => {
    setEdges(eds => addEdge({
      ...connection,
      type: 'smoothstep',
      markerEnd: { type: MarkerType.ArrowClosed }
    }, eds))
  }, [setEdges])

  // Add marriage node and edges between spouses
  const addMarriageConnection = useCallback((person1Id, person2Id, marriedDate, divorced = false) => {
    const marriageId = `marriage-${person1Id}-${person2Id}`
    const personNode = nodes.find(n => n.id === person1Id)
    const spouseNode = nodes.find(n => n.id === person2Id)

    const edgeStyle = divorced
      ? { stroke: '#d29922', strokeDasharray: '5,5' }
      : { stroke: '#d29922' }

    // Only create marriage node if it doesn't exist
    setNodes(nds => {
      if (nds.find(n => n.id === marriageId)) {
        return nds // Already exists
      }

      const position = {
        x: ((personNode?.position?.x || 300) + (spouseNode?.position?.x || 550)) / 2,
        y: (personNode?.position?.y || 100) + 40
      }

      const marriageNode = {
        id: marriageId,
        type: 'marriage',
        position,
        data: {
          marriage: {
            id: marriageId,
            spouse1Id: person1Id,
            spouse2Id: person2Id,
            marriedDate: marriedDate || new Date().toLocaleDateString('ru-RU'),
            divorced: divorced || false,
            divorceDate: null
          }
        }
      }

      return [...nds, marriageNode]
    })

    // Create edges: person -> marriage -> spouse
    setEdges(eds => {
      const edge1Id = `e-spouse-${person1Id}-${marriageId}`
      const edge2Id = `e-spouse-${person2Id}-${marriageId}`

      if (eds.find(e => e.id === edge1Id)) {
        return eds
      }

      return [
        ...eds,
        {
          id: edge1Id,
          source: person1Id,
          target: marriageId,
          type: 'straight',
          style: edgeStyle,
        },
        {
          id: edge2Id,
          source: person2Id,
          target: marriageId,
          type: 'straight',
          style: edgeStyle,
        }
      ]
    })
  }, [setNodes, setEdges, nodes])

  // Search functionality
  const handleSearch = useCallback((query) => {
    setSearchQuery(query)
    if (!query.trim()) {
      setSearchResults([])
      return
    }
    const q = query.toLowerCase()
    const results = Object.values(personsDb).filter(p =>
      p.full_name.toLowerCase().includes(q)
    )
    setSearchResults(results)

    if (results.length > 0 && reactFlowInstance) {
      const firstNode = nodes.find(n => n.id === results[0].id)
      if (firstNode) {
        reactFlowInstance.setCenter(firstNode.position.x + 100, firstNode.position.y + 50, { zoom: 1, duration: 500 })
      }
    }
  }, [personsDb, nodes, reactFlowInstance])

  // Handle node drag end - save positions
  const onNodeDragStop = useCallback((event, node) => {
    saveNodesToStorage(nodes)
  }, [nodes])

  // Handle double-click on canvas to create root
  const onDoubleClick = useCallback((event) => {
    if (event.target === event.currentTarget || event.target.classList.contains('react-flow__pane')) {
      const bounds = reactFlowWrapper.current?.getBoundingClientRect()
      if (bounds) {
        const position = {
          x: event.clientX - bounds.left - 100,
          y: event.clientY - bounds.top - 50
        }
        setModalOpen('create-root')
        window._pendingNodePosition = position
      }
    }
  }, [])

  // Load persons on mount
  useEffect(() => {
    loadPersons()
  }, [loadPersons])

  // Update nodes when persons change (preserve existing marriage nodes and edges)
  useEffect(() => {
    if (Object.keys(personsDb).length === 0) return

    setNodes(nds => {
      // Separate person nodes and marriage nodes
      const existingPersonNodeIds = new Set(nds.filter(n => n.type === 'person').map(n => n.id))
      const existingMarriageNodes = nds.filter(n => n.type === 'marriage')
      const positionMap = {}
      nds.forEach(n => { positionMap[n.id] = n.position })

      // Generate new person nodes from personsDb
      const newPersonNodes = personsToNodes(personsDb)

      // Merge: keep existing marriage nodes, add only missing person nodes
      const mergedPersonNodes = [...existingPersonNodeIds]
      const missingPersonNodes = newPersonNodes.filter(n => !existingPersonNodeIds.has(n.id))

      // Generate missing marriage nodes (for relationships not yet visualized)
      const existingMarriageIds = new Set(existingMarriageNodes.map(n => n.id))
      const marriageFlowNodes = getMarriageNodes(personsDb, [...missingPersonNodes, ...nds.filter(n => n.type === 'person')])
        .filter(n => !existingMarriageIds.has(n.id))

      const allNodes = [
        ...nds.filter(n => n.type === 'person').map(n => ({
          ...n,
          data: { ...n.data, searchQuery }
        })),
        ...missingPersonNodes.map(n => ({
          ...n,
          position: positionMap[n.id] || n.position,
          data: {
            ...n.data,
            onEdit: handleEdit,
            onAddChild: handleAddChild,
            onAddSpouse: handleAddSpouse,
            onDelete: handleDelete,
            onContextMenu: handleContextMenu,
            onInlineNameSave: handleInlineNameSave,
            searchQuery
          }
        })),
        ...marriageFlowNodes
      ]

      return allNodes
    })

    // Update edges - keep existing edges, only add missing spouse edges
    setEdges(eds => {
      const newEdges = personsToEdges(personsDb)
      const existingEdgeIds = new Set(eds.map(e => e.id))

      const missingEdges = newEdges.filter(e => !existingEdgeIds.has(e.id))
      if (missingEdges.length > 0) {
        return [...eds, ...missingEdges]
      }
      return eds
    })
  }, [personsDb, personsToNodes, personsToEdges, getMarriageNodes, setNodes, setEdges, handleEdit, handleAddChild, handleAddSpouse, handleDelete, handleContextMenu, handleInlineNameSave, searchQuery])

  // Handle edge connection from source handle to create child
  const onConnect = useCallback((connection) => {
    if (!connection.source) return
    
    const sourceNode = nodes.find(n => n.id === connection.source)
    if (!sourceNode) return

    setSelectedId(connection.source)
    
    // Calculate position based on pointer or offset from source
    const position = {
      x: sourceNode.position.x + 200,
      y: sourceNode.position.y + 150
    }
    
    setModalOpen('add-child')
    window._pendingNodePosition = position
  }, [nodes])

  // Save positions periodically
  useEffect(() => {
    const interval = setInterval(() => {
      saveNodesToStorage(nodes)
      saveEdgesToStorage(edges)
    }, 2000)
    return () => clearInterval(interval)
  }, [nodes, edges])

  // Export all data as JSON
  const handleExportJson = () => {
    const data = {
      persons: personsDb,
      nodes,
      edges
    }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `family_tree_${new Date().toISOString().split('T')[0]}.json`
    a.click()
    URL.revokeObjectURL(url)
    showToast('Экспорт завершён', 'success')
  }

  // Export as .md files (ZIP)
  const handleExportMd = async () => {
    let JSZip
    if (window.JSZip) {
      JSZip = window.JSZip
    } else {
      try {
        const module = await import('jszip')
        JSZip = module.default
        window.JSZip = JSZip
      } catch (e) {
        showToast('Ошибка загрузки библиотеки', 'error')
        return
      }
    }

    const zip = new JSZip()
    const personsFolder = zip.folder('tree/persons')

    Object.values(personsDb).forEach(person => {
      const content = serializePersonToMd(person)
      personsFolder.file(`${person.id}.md`, content)
    })

    zip.generateAsync({ type: 'blob' }).then(blob => {
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `family_tree_${new Date().toISOString().split('T')[0]}.zip`
      a.click()
      URL.revokeObjectURL(url)
      showToast('ZIP с .md файлами сохранён', 'success')
    })
  }

  // Save all persons as .md files to a directory (using File System Access API)
  const handleSaveToDirectory = async () => {
    if (!('showDirectoryPicker' in window)) {
      showToast('Ваш браузер не поддерживает запись файлов', 'error')
      return
    }

    try {
      // Request access and store handle in context
      const dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' })

      // Store handle in context for auto-save
      directoryHandle.current = dirHandle
      try {
        localStorage.setItem('family_tree_dir_handle', 'granted')
      } catch (e) {}

      // Create tree/persons directory structure
      const treeHandle = await dirHandle.getDirectoryHandle('tree', { create: true })
      const personsHandle = await treeHandle.getDirectoryHandle('persons', { create: true })

      const persons = Object.values(personsDb)
      let saved = 0

      for (const person of persons) {
        const content = serializePersonToMd(person)
        const fileHandle = await personsHandle.getFileHandle(`${person.id}.md`, { create: true })
        const writable = await fileHandle.createWritable()
        await writable.write(content)
        await writable.close()
        saved++
      }

      showToast(`Сохранено ${saved} .md файлов. Автосохранение включено!`, 'success')
    } catch (e) {
      if (e.name !== 'AbortError') {
        console.error('Save error:', e)
        showToast('Ошибка сохранения', 'error')
      }
    }
  }

  // Import from JSON
  const handleImportJson = (event) => {
    const file = event.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = (e) => {
      try {
        const imported = JSON.parse(e.target.result)
        if (imported.persons) {
          Object.values(imported.persons).forEach(p => savePerson(p))
        }
        if (imported.nodes) {
          saveNodesToStorage(imported.nodes.map(n => ({
            ...n,
            data: { ...n.data, person: personsDb[n.data?.person?.id] || n.data?.person }
          })))
        }
        if (imported.edges) {
          saveEdgesToStorage(imported.edges)
          setEdges(imported.edges)
        }
        showToast(`Импортировано ${imported.persons ? Object.keys(imported.persons).length : 0} персон`, 'success')
      } catch (err) {
        showToast('Ошибка импорта', 'error')
      }
    }
    reader.readAsText(file)
    event.target.value = ''
  }

  // Import from ZIP (.md files)
  const handleImportZip = (event) => {
    const file = event.target.files?.[0]
    if (!file) return

    const { default: JSZip } = window.JSZip || {}
    const reader = new FileReader()
    reader.onload = (e) => {
      JSZip.loadAsync(e.target.result).then(zip => {
        const mdFiles = Object.keys(zip.files).filter(name => name.endsWith('.md') && name.includes('persons/'))
        let count = 0

        const promises = mdFiles.map(name => {
          return zip.file(name).async('string').then(content => {
            try {
              const fmMatch = content.match(/^---\n([\s\S]*?)\n---/)
              if (!fmMatch) return

              const lines = fmMatch[1].split('\n')
              const data = {}
              let currentKey = null
              let multiLine = false
              let multiLineKey = null

              lines.forEach(line => {
                if (multiLine) {
                  if (line.startsWith('  ')) {
                    data[multiLineKey] = (data[multiLineKey] || '') + '\n' + line.trim()
                  } else {
                    multiLine = false
                    multiLineKey = null
                  }
                }
                if (!multiLine) {
                  const kv = line.match(/^(\w+):\s*(.*)$/)
                  if (kv) {
                    currentKey = kv[1]
                    let value = kv[2].trim()

                    if (value === '|-' || value === '|') {
                      multiLine = true
                      multiLineKey = currentKey
                      data[currentKey] = ''
                    } else if (value === 'null') {
                      data[currentKey] = null
                    } else if (value.startsWith('"') && value.endsWith('"')) {
                      data[currentKey] = value.slice(1, -1)
                    } else if (value.startsWith('[') && value.endsWith(']')) {
                      try { data[currentKey] = JSON.parse(value) } catch { data[currentKey] = [] }
                    } else {
                      data[currentKey] = value
                    }
                  }
                }
              })

              // Parse relationships
              const relMatch = content.match(/relationships:\s*\n([\s\S]*?)(?=\n---)/)
              if (relMatch) {
                const relLines = relMatch[1].split('\n').filter(l => l.trim())
                data.relationships = { spouse: [], father: null, mother: null, children: [] }
                let currentSection = null

                relLines.forEach(l => {
                  if (l.startsWith('  spouse:')) { currentSection = 'spouse' }
                  else if (l.startsWith('  father:')) {
                    const m = l.match(/father:\s*"?([^"]+)"?/)
                    if (m) data.relationships.father = { id: m[1] }
                  }
                  else if (l.startsWith('  mother:')) {
                    const m = l.match(/mother:\s*"?"?([^"]+)"?/)
                    if (m) data.relationships.mother = { id: m[1] }
                  }
                  else if (l.startsWith('  children:')) { currentSection = 'children' }
                  else if (currentSection === 'spouse' && l.includes('id:')) {
                    const m = l.match(/id:\s*"?([^"]+)"?/)
                    if (m) data.relationships.spouse.push({ id: m[1] })
                  }
                  else if (currentSection === 'children' && l.includes('-')) {
                    const m = l.match(/- "([^"]+)"/)
                    if (m) data.relationships.children.push(m[1])
                  }
                })
              } else {
                data.relationships = { spouse: [], father: null, mother: null, children: [] }
              }

              if (data.id && data.full_name) {
                const person = {
                  id: data.id,
                  full_name: data.full_name,
                  gender: data.gender || 'male',
                  birth_date: data.birth_date || '',
                  death_date: data.death_date || null,
                  photo_main: data.photo_main || null,
                  photos: data.photos || [],
                  description: data.description || '',
                  comments: data.comments || [],
                  relationships: data.relationships || { spouse: [], father: null, mother: null, children: [] }
                }
                savePerson(person)
                count++
              }
            } catch (err) {
              console.warn('Failed to parse:', name, err)
            }
          })
        })

        Promise.all(promises).then(() => {
          showToast(`Импортировано ${count} .md файлов`, 'success')
        })
      }).catch(err => {
        showToast('Ошибка чтения ZIP', 'error')
      })
    }
    reader.readAsText(file)
    event.target.value = ''
  }

  const selectedPerson = selectedId ? personsDb[selectedId] : null

  return (
    <div className="app">
      {toast && (
        <div className={`toast toast-${toast.type}`}>
          {toast.message}
        </div>
      )}

      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          person={contextMenu.person}
          onAddChild={(id) => { setSelectedId(id); setModalOpen('add-child') }}
          onAddSpouse={(id) => { setSelectedId(id); setModalOpen('add-spouse') }}
          onEdit={(id) => { setSelectedId(id); setModalOpen('edit') }}
          onDelete={(id) => { handleDelete(id); setContextMenu(null) }}
          onClose={() => setContextMenu(null)}
        />
      )}

      <header className="header">
        <h1>🌳 Family Tree Anzay</h1>
        <div className="toolbar">
          <button className="btn" onClick={() => { window._pendingNodePosition = { x: 300, y: 100 }; setModalOpen('create-root') }}>
            + Корень
          </button>
          {selectedPerson && (
            <>
              <button className="btn" onClick={() => setModalOpen('add-child')}>+ Ребёнок</button>
              <button className="btn" onClick={() => setModalOpen('add-spouse')}>+ Супруг(а)</button>
              <button className="btn btn-edit" onClick={() => setModalOpen('edit')}>✏️</button>
            </>
          )}
          <div className="toolbar-divider" />

          {/* 🔍 Search */}
          <div className="search-box">
            <span className="search-icon">🔍</span>
            <input
              type="text"
              placeholder="Поиск по ФИО..."
              value={searchQuery}
              onChange={e => handleSearch(e.target.value)}
              className="search-input"
            />
            {searchQuery && (
              <button className="search-clear" onClick={() => handleSearch('')}>✕</button>
            )}
          </div>

          {/* Search results dropdown */}
          {searchResults.length > 0 && (
            <div className="search-results">
              {searchResults.slice(0, 5).map(p => (
                <div
                  key={p.id}
                  className="search-result-item"
                  onClick={() => {
                    setSelectedId(p.id)
                    const node = nodes.find(n => n.id === p.id)
                    if (node && reactFlowInstance) {
                      reactFlowInstance.setCenter(node.position.x + 100, node.position.y + 50, { zoom: 1, duration: 500 })
                    }
                    setSearchQuery('')
                    setSearchResults([])
                  }}
                >
                  {getGenderEmoji(p.gender)} {p.full_name}
                </div>
              ))}
            </div>
          )}

          <div className="toolbar-divider" />

          {/* Save Status Indicator */}
          <div className="save-status" title={
            fsStatus === 'granted' ? 'Автосохранение в .md включено' :
            fsStatus === 'denied' ? 'Автосохранение отключено (выберите папку вручную)' :
            fsStatus === 'requesting' ? 'Выберите папку для сохранения...' :
            'localStorage + .md файлы'
          }>
            {isSaving ? (
              <span className="save-indicator saving">💾 Сохранение...</span>
            ) : fsStatus === 'granted' ? (
              <span className="save-indicator saved">✓ {lastSaveTime || 'Сохранено'}</span>
            ) : fsStatus === 'denied' ? (
              <span className="save-indicator denied" onClick={handleSaveToDirectory} style={{cursor: 'pointer'}}>⚠ Папка</span>
            ) : (
              <span className="save-indicator local">💾 localStorage</span>
            )}
          </div>

          <button className="btn" onClick={handleSaveToDirectory} title="Сохранить .md файлы в папку">💾 Сохранить</button>
          <button className="btn" onClick={() => {
            const { nodes: layoutedNodes } = getLayoutedElements(nodes, edges)
            setNodes(layoutedNodes)
            setTimeout(() => reactFlowInstance?.fitView(), 100)
          }} title="Автоматическая раскладка">📐 Auto Layout</button>
          <button className="btn" onClick={handleExportJson} title="Экспорт JSON">📤 JSON</button>
          <button className="btn" onClick={handleExportMd} title="Экспорт .md ZIP">📤 .md</button>
          <label className="btn" title="Импорт ZIP (.md файлы)">
            📥 .md
            <input type="file" accept=".zip" onChange={handleImportZip} style={{ display: 'none' }} />
          </label>
          <label className="btn" title="Импорт JSON">
            📥 JSON
            <input type="file" accept=".json" onChange={handleImportJson} style={{ display: 'none' }} />
          </label>
        </div>
      </header>

      <main className="main-content" ref={reactFlowWrapper} style={{ width: '100%', height: 'calc(100vh - 60px)' }}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onInit={setReactFlowInstance}
          nodeTypes={nodeTypes}
          onConnect={onConnect}
          onNodeDragStop={onNodeDragStop}
          onDoubleClick={onDoubleClick}
          fitView
          fitViewOptions={{ padding: 0.2 }}
          minZoom={0.1}
          maxZoom={2}
          defaultEdgeOptions={{
            type: 'smoothstep',
          }}
          style={{ width: '100%', height: '100%' }}
        >
          <Controls />
          <MiniMap
            nodeColor={(n) => n.selected ? '#a371f7' : '#21262d'}
            maskColor="rgba(13, 17, 23, 0.8)"
          />
          <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="#30363d" />

          {nodes.length === 0 && (
            <Panel position="top-center">
              <div className="empty-hint">
                <h3>🌳 Древо пусто</h3>
                <p>Двойной клик на canvas создаст первого человека</p>
                <p>или нажмите кнопку "+ Корень"</p>
              </div>
            </Panel>
          )}
        </ReactFlow>
      </main>

      {/* Create Root Modal */}
      {modalOpen === 'create-root' && (
        <PersonModal
          mode="create"
          position={window._pendingNodePosition}
          onClose={() => { window._pendingNodePosition = null; setModalOpen(null) }}
          onSave={(data) => {
            const position = window._pendingNodePosition || { x: 300, y: 100 }
            const p = createPerson(data)
            addNode(p, position)
            setSelectedId(p.id)
            window._pendingNodePosition = null
            setModalOpen(null)
            showToast('Корень добавлен', 'success')
          }}
        />
      )}

      {/* Add Child Modal */}
      {modalOpen === 'add-child' && selectedPerson && (
        <ChildModal
          parent={selectedPerson}
          parentNode={nodes.find(n => n.id === selectedId)}
          siblings={nodes.filter(n => {
            const pn = personsDb[n.id]
            return pn?.relationships?.father?.id === selectedId || pn?.relationships?.mother?.id === selectedId
          })}
          personsDb={personsDb}
          onClose={() => setModalOpen(null)}
          onSave={(data) => {
            const p = createPerson({ ...data, parentId: selectedId, parentGender: selectedPerson.gender })

            const parentNode = nodes.find(n => n.id === selectedId)
            const siblings = nodes.filter(n => {
              const pn = personsDb[n.id]
              return pn?.relationships?.father?.id === selectedId || pn?.relationships?.mother?.id === selectedId
            })
            const position = {
              x: (parentNode?.position?.x || 300) + (siblings.length * 180),
              y: (parentNode?.position?.y || 100) + 180
            }

            addNode(p, position)

            addEdgeConnection({
              source: selectedId,
              target: p.id
            })

            setSelectedId(p.id)
            setModalOpen(null)
            showToast('Ребёнок добавлен', 'success')
          }}
        />
      )}

      {/* Add Spouse Modal */}
      {modalOpen === 'add-spouse' && selectedPerson && (
        <PersonModal
          mode="create"
          spouseOf={selectedPerson}
          onClose={() => setModalOpen(null)}
          onSave={(data) => {
            const spouse = createPerson(data)
            const marriedDate = new Date().toLocaleDateString('ru-RU')

            // Link spouses in database
            linkSpouse(selectedId, spouse.id)

            const personNode = nodes.find(n => n.id === selectedId)
            const spousesCount = (selectedPerson.relationships?.spouse || []).length

            // Position spouse to the RIGHT
            const spousePosition = {
              x: (personNode?.position?.x || 300) + 250,
              y: (personNode?.position?.y || 100) + (spousesCount * 80)
            }

            addNode(spouse, spousePosition)

            // Use unified function to create marriage node and edges
            addMarriageConnection(selectedId, spouse.id, marriedDate)

            setSelectedId(spouse.id)
            setModalOpen(null)
            showToast('Супруг(а) добавлен(а)', 'success')
          }}
        />
      )}

      {/* Edit Modal */}
      {modalOpen === 'edit' && selectedPerson && (
        <PersonModal
          mode="edit"
          person={selectedPerson}
          onClose={() => setModalOpen(null)}
          onSave={(data) => {
            const updated = { ...selectedPerson, ...data }
            savePerson(updated)

            setNodes(nds => nds.map(n =>
              n.id === selectedId
                ? { ...n, data: { ...n.data, person: updated } }
                : n
            ))

            setModalOpen(null)
            showToast('Сохранено', 'success')
          }}
          onDelete={() => {
            if (confirm('Удалить этого человека?')) {
              deletePerson(selectedId)
              setSelectedId(null)
              setModalOpen(null)
              showToast('Удалено', 'info')
            }
          }}
          onMarkDivorce={(spouseId) => {
            markDivorce(selectedId, spouseId)
            showToast('Развод зарегистрирован', 'info')
            setEdges(eds => eds.map(e => {
              if ((e.source === selectedId && e.target === spouseId) ||
                  (e.source === spouseId && e.target === selectedId)) {
                return {
                  ...e,
                  style: { ...e.style, stroke: '#d29922', strokeDasharray: '5,5' }
                }
              }
              return e
            }))
          }}
        />
      )}
    </div>
  )
}

// Person Modal Component
function PersonModal({ mode, person, parentId, parentGender, spouseOf, position, onClose, onSave, onDelete, onMarkDivorce }) {
  const { personsDb, savePerson } = useFamilyTree()
  const [form, setForm] = useState(person ? { ...person } : {
    full_name: '',
    gender: 'male',
    birth_date: '',
    death_date: '',
    description: '',
    photo_main: ''
  })

  const [newComment, setNewComment] = useState('')

  const isCreate = mode === 'create'

  const handleSave = () => {
    const data = {
      ...form,
      death_date: form.death_date || null,
      photo_main: form.photo_main || null
    }
    onSave(data)
  }

  const handleAddComment = () => {
    if (!newComment.trim()) return
    const comments = form.comments || []
    comments.push({
      author: 'Сергей',
      text: newComment.trim(),
      date: new Date().toLocaleDateString('ru-RU')
    })
    setForm({ ...form, comments })
    setNewComment('')
  }

  const handleRemoveComment = (index) => {
    const comments = [...(form.comments || [])]
    comments.splice(index, 1)
    setForm({ ...form, comments })
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            {isCreate
              ? parentId
                ? 'Добавить ребёнка'
                : spouseOf
                  ? 'Добавить супруга(у)'
                  : 'Новый корень'
              : 'Редактировать'}
          </h2>
          <button className="btn-close" onClick={onClose}>✕</button>
        </div>

        <div className="modal-body">
          {form.photo_main && (
            <div className="photo-preview">
              <img src={form.photo_main} alt="Preview" />
            </div>
          )}

          <div className="form-row">
            <div className="form-group flex-2">
              <label>ФИО *</label>
              <input
                type="text"
                value={form.full_name}
                onChange={e => setForm({ ...form, full_name: e.target.value })}
                placeholder="Иванов Иван Иванович"
              />
            </div>
            <div className="form-group">
              <label>Пол</label>
              <select
                value={form.gender}
                onChange={e => setForm({ ...form, gender: e.target.value })}
              >
                <option value="male">♂ Мужской</option>
                <option value="female">♀ Женский</option>
              </select>
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>Дата рождения</label>
              <input
                type="text"
                value={form.birth_date}
                onChange={e => setForm({ ...form, birth_date: e.target.value })}
                placeholder="01.01.1950"
              />
            </div>
            <div className="form-group">
              <label>Дата смерти</label>
              <input
                type="text"
                value={form.death_date || ''}
                onChange={e => setForm({ ...form, death_date: e.target.value })}
                placeholder="01.01.2020 (пусто = жив)"
              />
            </div>
          </div>

          <div className="form-group">
            <label>Фото (URL)</label>
            <input
              type="text"
              value={form.photo_main || ''}
              onChange={e => setForm({ ...form, photo_main: e.target.value })}
              placeholder="https://example.com/photo.jpg"
            />
          </div>

          <div className="form-group">
            <label>Загрузить фото</label>
            <div className="file-upload">
              <input
                type="file"
                accept="image/*"
                onChange={e => {
                  const file = e.target.files?.[0]
                  if (!file) return
                  const reader = new FileReader()
                  reader.onload = (ev) => {
                    setForm({ ...form, photo_main: ev.target.result })
                  }
                  reader.readAsDataURL(file)
                }}
              />
              <span className="file-hint">JPG, PNG, WEBP до 5MB</span>
            </div>
          </div>

          {!isCreate && (
            <div className="photo-gallery-block">
              <h3>Галерея фото</h3>
              <div className="photo-gallery">
                {(form.photos || []).map((photo, i) => (
                  <div key={i} className="photo-gallery-item">
                    <img src={photo} alt={`Фото ${i + 1}`} onClick={() => setForm({ ...form, photo_main: photo })} />
                    <button className="delete-btn" onClick={() => {
                      const photos = [...(form.photos || [])]
                      photos.splice(i, 1)
                      setForm({ ...form, photos })
                    }}>✕</button>
                  </div>
                ))}
              </div>
              <div className="add-photo">
                <input
                  type="file"
                  accept="image/*"
                  onChange={e => {
                    const file = e.target.files?.[0]
                    if (!file) return
                    const reader = new FileReader()
                    reader.onload = (ev) => {
                      const photos = form.photos || []
                      photos.push(ev.target.result)
                      setForm({ ...form, photos })
                    }
                    reader.readAsDataURL(file)
                  }}
                />
              </div>
            </div>
          )}

          <div className="form-group">
            <label>Описание</label>
            <textarea
              rows={3}
              value={form.description}
              onChange={e => setForm({ ...form, description: e.target.value })}
              placeholder="Биография, факты, история..."
            />
          </div>

          {!isCreate && person && (
            <div className="relationships-block">
              <h3>Родственники</h3>

              {person.relationships?.father && (
                <div className="rel-item">
                  <span className="rel-badge father">👨 Отец</span>
                  <span className="rel-name">{personsDb[person.relationships.father.id]?.full_name || '?'}</span>
                </div>
              )}

              {person.relationships?.mother && (
                <div className="rel-item">
                  <span className="rel-badge mother">👩 Мать</span>
                  <span className="rel-name">{personsDb[person.relationships.mother.id]?.full_name || '?'}</span>
                </div>
              )}

              {person.relationships?.spouse?.length > 0 && (
                <div className="rel-item">
                  <span className="rel-badge spouse">⚭ Супруги</span>
                  <div className="rel-list">
                    {person.relationships.spouse.map((s, i) => (
                      <div key={i} className="spouse-item">
                        <span className="rel-name">
                          {s.divorced && <span className="divorced-tag">⚭✕ </span>}
                          {personsDb[s.id]?.full_name || '?'}
                        </span>
                        {s.married_date && <span className="rel-dates"> с {s.married_date}</span>}
                        {s.divorced && s.divorce_date && <span className="rel-dates"> по {s.divorce_date}</span>}
                        {!s.divorced && onMarkDivorce && (
                          <button className="btn-micro" onClick={() => onMarkDivorce(s.id)} title="Отметить развод">⚭✕</button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {person.relationships?.children?.length > 0 && (
                <div className="rel-item">
                  <span className="rel-badge children">👶 Дети</span>
                  <div className="rel-list">
                    {person.relationships.children.map(id => (
                      <span key={id} className="rel-name">{personsDb[id]?.full_name || '?'}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {!isCreate && (
            <div className="comments-block">
              <h3>Комментарии</h3>
              <div className="comments-list">
                {(form.comments || []).map((c, i) => (
                  <div key={i} className="comment-item">
                    <div className="comment-header">
                      <span className="comment-author">{c.author}</span>
                      <span className="comment-date">{c.date}</span>
                      <button className="btn-micro btn-delete" onClick={() => handleRemoveComment(i)}>✕</button>
                    </div>
                    <div className="comment-text">{c.text}</div>
                  </div>
                ))}
              </div>
              <div className="add-comment">
                <input
                  type="text"
                  value={newComment}
                  onChange={e => setNewComment(e.target.value)}
                  placeholder="Новый комментарий..."
                  onKeyPress={e => e.key === 'Enter' && handleAddComment()}
                />
                <button className="btn" onClick={handleAddComment}>+</button>
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn btn-primary" onClick={handleSave} disabled={!form.full_name}>
            {isCreate ? 'Создать' : 'Сохранить'}
          </button>
          {!isCreate && person && (
            <button className="btn" onClick={() => downloadPersonAsMd(person)} title="Скачать .md файл">
              📄 .md
            </button>
          )}
          {!isCreate && onDelete && (
            <button className="btn btn-danger" onClick={onDelete}>Удалить</button>
          )}
          <button className="btn" onClick={onClose}>Отмена</button>
        </div>
      </div>
    </div>
  )
}

// Child Modal with marriage selection
function ChildModal({ parent, parentNode, siblings, personsDb, onClose, onSave }) {
  const { getMarriagesForPerson } = useFamilyTree()
  const [form, setForm] = useState({
    full_name: '',
    gender: 'male',
    birth_date: '',
    death_date: '',
    description: '',
    photo_main: ''
  })

  // Get existing marriages for this parent
  const marriages = parent.relationships?.spouse?.map(s => ({
    id: `marriage-${parent.id}-${s.id}`,
    spouseId: s.id,
    spouseName: personsDb[s.id]?.full_name || '?',
    marriedDate: s.married_date || ''
  })) || []

  // Selected marriage (null = no marriage selected = direct child)
  const [selectedMarriageId, setSelectedMarriageId] = useState(
    marriages.length === 1 ? marriages[0].id : null
  )

  const isCreate = true

  const handleSave = () => {
    const data = {
      ...form,
      death_date: form.death_date || null,
      photo_main: form.photo_main || null,
      // If no marriage selected, this is a direct child
      marriageId: selectedMarriageId
    }
    onSave(data)
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Добавить ребёнка</h2>
          <button className="btn-close" onClick={onClose}>✕</button>
        </div>

        <div className="modal-body">
          {/* Marriage Selection */}
          {marriages.length > 1 && (
            <div className="form-group">
              <label>Выберите брак:</label>
              <div className="marriage-selector">
                <label className="radio-option">
                  <input
                    type="radio"
                    name="marriage"
                    checked={selectedMarriageId === null}
                    onChange={() => setSelectedMarriageId(null)}
                  />
                  <span>Без брака (напрямую)</span>
                </label>
                {marriages.map(m => (
                  <label key={m.id} className="radio-option">
                    <input
                      type="radio"
                      name="marriage"
                      checked={selectedMarriageId === m.id}
                      onChange={() => setSelectedMarriageId(m.id)}
                    />
                    <span>Брак с {m.spouseName} ({m.marriedDate || '?'})</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {marriages.length === 1 && (
            <div className="form-hint">
              Ребёнок будет добавлен к браку с {marriages[0].spouseName}
            </div>
          )}

          <div className="form-row">
            <div className="form-group flex-2">
              <label>ФИО ребёнка *</label>
              <input
                type="text"
                value={form.full_name}
                onChange={e => setForm({ ...form, full_name: e.target.value })}
                placeholder="Иванов Иван Иванович"
              />
            </div>
            <div className="form-group">
              <label>Пол</label>
              <select
                value={form.gender}
                onChange={e => setForm({ ...form, gender: e.target.value })}
              >
                <option value="male">♂ Мужской</option>
                <option value="female">♀ Женский</option>
              </select>
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>Дата рождения</label>
              <input
                type="text"
                value={form.birth_date}
                onChange={e => setForm({ ...form, birth_date: e.target.value })}
                placeholder="01.01.2010"
              />
            </div>
            <div className="form-group">
              <label>Дата смерти (если applicable)</label>
              <input
                type="text"
                value={form.death_date || ''}
                onChange={e => setForm({ ...form, death_date: e.target.value })}
                placeholder="Пусто = жив"
              />
            </div>
          </div>

          <div className="form-group">
            <label>Фото (URL)</label>
            <input
              type="text"
              value={form.photo_main || ''}
              onChange={e => setForm({ ...form, photo_main: e.target.value })}
              placeholder="https://example.com/photo.jpg"
            />
          </div>

          <div className="form-group">
            <label>Загрузить фото</label>
            <div className="file-upload">
              <input
                type="file"
                accept="image/*"
                onChange={e => {
                  const file = e.target.files?.[0]
                  if (!file) return
                  const reader = new FileReader()
                  reader.onload = (ev) => {
                    setForm({ ...form, photo_main: ev.target.result })
                  }
                  reader.readAsDataURL(file)
                }}
              />
              <span className="file-hint">JPG, PNG, WEBP до 5MB</span>
            </div>
          </div>

          <div className="form-group">
            <label>Описание</label>
            <textarea
              rows={3}
              value={form.description}
              onChange={e => setForm({ ...form, description: e.target.value })}
              placeholder="Биография, факты..."
            />
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn btn-primary" onClick={handleSave} disabled={!form.full_name}>
            Создать
          </button>
          <button className="btn" onClick={onClose}>Отмена</button>
        </div>
      </div>
    </div>
  )
}

function App() {
  return (
    <FamilyTreeProvider>
      <AppContent />
    </FamilyTreeProvider>
  )
}

export default App
