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

// Generate UUID
const generateId = () => {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16)
  })
}

// Generate initials from name
const getInitials = (name) => {
  return name.split(' ').map(p => p[0]).join('').substring(0, 2).toUpperCase()
}

// Gender emoji
const getGenderEmoji = (gender) => gender === 'female' ? '♀' : '♂'

// LocalStorage persistence
const STORAGE_KEY = 'family_tree_anzay_v2'
const NODES_KEY = 'family_tree_anzay_nodes'
const EDGES_KEY = 'family_tree_anzay_edges'

const loadFromStorage = () => {
  try {
    const data = localStorage.getItem(STORAGE_KEY)
    return data ? JSON.parse(data) : {}
  } catch (e) {
    console.warn('Failed to load from localStorage:', e)
    return {}
  }
}

const saveToStorage = (personsDb) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(personsDb))
  } catch (e) {
    console.warn('Failed to save to localStorage:', e)
  }
}

const loadNodesFromStorage = () => {
  try {
    const data = localStorage.getItem(NODES_KEY)
    return data ? JSON.parse(data) : null
  } catch (e) {
    return null
  }
}

const saveNodesToStorage = (nodes) => {
  try {
    localStorage.setItem(NODES_KEY, JSON.stringify(nodes))
  } catch (e) {}
}

const loadEdgesFromStorage = () => {
  try {
    const data = localStorage.getItem(EDGES_KEY)
    return data ? JSON.parse(data) : null
  } catch (e) {
    return null
  }
}

const saveEdgesToStorage = (edges) => {
  try {
    localStorage.setItem(EDGES_KEY, JSON.stringify(edges))
  } catch (e) {}
}

// Serialize person to .md content
const serializePersonToMd = (person) => {
  let fm = '---\n'
  fm += `id: "${person.id}"\n`
  fm += `full_name: "${person.full_name}"\n`
  fm += `gender: "${person.gender}"\n`
  fm += `birth_date: "${person.birth_date || ''}"\n`
  fm += `death_date: ${person.death_date ? `"${person.death_date}"` : 'null'}\n`
  fm += `photo_main: ${person.photo_main ? `"${person.photo_main}"` : 'null'}\n`
  fm += `photos: ${JSON.stringify(person.photos || [])}\n`
  fm += `description: |-\n  ${(person.description || '').replace(/\n/g, '\n  ')}\n`
  fm += `comments: ${JSON.stringify(person.comments || [])}\n`
  fm += `relationships:\n`
  if (person.relationships) {
    if (person.relationships.spouse?.length > 0) {
      fm += `  spouse:\n`
      person.relationships.spouse.forEach(s => {
        fm += `    - id: "${s.id}"\n`
        if (s.married_date) fm += `      married_date: "${s.married_date}"\n`
        if (s.divorced) fm += `      divorced: true\n`
        if (s.divorce_date) fm += `      divorce_date: "${s.divorce_date}"\n`
      })
    }
    if (person.relationships.father) {
      fm += `  father: "${person.relationships.father.id}"\n`
    }
    if (person.relationships.mother) {
      fm += `  mother: "${person.relationships.mother.id}"\n`
    }
    if (person.relationships.children?.length > 0) {
      fm += `  children:\n`
      person.relationships.children.forEach(cid => {
        fm += `    - "${cid}"\n`
      })
    }
  }
  fm += '---\n'
  return fm
}

// In-memory storage
let personsDb = {}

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
  const { person, onEdit, onAddChild, onAddSpouse, onDelete, onContextMenu, searchQuery } = data
  const isHighlighted = searchQuery && person.full_name.toLowerCase().includes(searchQuery.toLowerCase())

  return (
    <div
      className={`person-node ${selected ? 'selected' : ''} ${isHighlighted ? 'highlighted' : ''}`}
      onContextMenu={(e) => { e.preventDefault(); onContextMenu(e, person) }}
    >
      <Handle type="target" position={Position.Top} className="handle" />

      <div className="node-inner" onClick={() => onEdit(person)}>
        <div className="node-photo">
          {person.photo_main ? (
            <img src={person.photo_main} alt={person.full_name} />
          ) : (
            <div className="initials">{getInitials(person.full_name)}</div>
          )}
        </div>
        <div className="node-info">
          <div className="node-name">{person.full_name}</div>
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
}

function App() {
  const [persons, setPersons] = useState({})
  const [selectedId, setSelectedId] = useState(null)
  const [modalOpen, setModalOpen] = useState(null)
  const [toast, setToast] = useState(null)
  const reactFlowWrapper = useRef(null)
  const [reactFlowInstance, setReactFlowInstance] = useState(null)

  // Context menu state
  const [contextMenu, setContextMenu] = useState(null)

  // Search state
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState([])

  // Load persons from localStorage
  const loadPersons = useCallback(() => {
    const stored = loadFromStorage()
    personsDb = stored
    setPersons({ ...personsDb })
  }, [])

  // Convert persons to nodes
  const personsToNodes = useCallback((personsMap) => {
    const savedNodes = loadNodesFromStorage()
    if (savedNodes && savedNodes.length > 0) {
      return savedNodes.map(n => ({
        ...n,
        type: 'person',
        data: {
          ...n.data,
          person: personsMap[n.data?.person?.id] || n.data.person,
          searchQuery
        }
      }))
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

  // Convert persons to edges
  const personsToEdges = useCallback((personsMap) => {
    const savedEdges = loadEdgesFromStorage()
    if (savedEdges && savedEdges.length > 0) {
      return savedEdges
    }

    const edges = []
    Object.values(personsMap).forEach(person => {
      if (!person.relationships) return

      if (person.relationships.father?.id) {
        edges.push({
          id: `e-${person.relationships.father.id}-${person.id}`,
          source: person.relationships.father.id,
          target: person.id,
          type: 'smoothstep',
          markerEnd: { type: MarkerType.ArrowClosed },
          style: { stroke: '#8b949e' }
        })
      }
      if (person.relationships.mother?.id) {
        const exists = edges.find(e => e.source === person.relationships.mother.id && e.target === person.id)
        if (!exists) {
          edges.push({
            id: `e-${person.relationships.mother.id}-${person.id}`,
            source: person.relationships.mother.id,
            target: person.id,
            type: 'smoothstep',
            markerEnd: { type: MarkerType.ArrowClosed },
            style: { stroke: '#8b949e' }
          })
        }
      }

      if (person.relationships.spouse?.length > 0) {
        person.relationships.spouse.forEach(s => {
          if (s.divorced) {
            edges.push({
              id: `e-spouse-${person.id}-${s.id}`,
              source: person.id,
              target: s.id,
              type: 'step',
              markerEnd: { type: MarkerType.ArrowClosed },
              style: { stroke: '#d29922', strokeDasharray: '5,5' },
              label: '⚭✕',
              labelStyle: { fill: '#f85149', fontSize: 10 }
            })
          } else {
            edges.push({
              id: `e-spouse-${person.id}-${s.id}`,
              source: person.id,
              target: s.id,
              type: 'straight',
              style: { stroke: '#d29922' },
              markerEnd: { type: MarkerType.ArrowClosed }
            })
          }
        })
      }
    })

    return edges
  }, [])

  const [nodes, setNodes, onNodesChange] = useNodesState([])
  const [edges, setEdges, onEdgesChange] = useEdgesState([])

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

  // Save person to storage
  const savePerson = useCallback((person) => {
    personsDb[person.id] = person
    saveToStorage(personsDb)
    setPersons({ ...personsDb })
  }, [])

  // Delete person
  const deletePerson = useCallback((id) => {
    delete personsDb[id]
    Object.values(personsDb).forEach(p => {
      if (p.relationships?.spouse) {
        p.relationships.spouse = p.relationships.spouse.filter(s => s.id !== id)
      }
      if (p.relationships?.children) {
        p.relationships.children = p.relationships.children.filter(c => c !== id)
      }
      if (p.relationships?.father?.id === id) p.relationships.father = null
      if (p.relationships?.mother?.id === id) p.relationships.mother = null
    })
    saveToStorage(personsDb)
    setPersons({ ...personsDb })

    setNodes(nds => nds.filter(n => n.id !== id))
    setEdges(eds => eds.filter(e => e.source !== id && e.target !== id))
  }, [setNodes, setEdges])

  // Show toast message
  const showToast = useCallback((message, type = 'info') => {
    setToast({ message, type })
    setTimeout(() => setToast(null), 3000)
  }, [])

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
    savePerson(person)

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
        savePerson(person)
      }
    }

    return person
  }, [savePerson])

  // Link spouse
  const linkSpouse = useCallback((person1Id, person2Id) => {
    const date = new Date().toLocaleDateString('ru-RU')

    if (!personsDb[person1Id].relationships.spouse) {
      personsDb[person1Id].relationships.spouse = []
    }
    personsDb[person1Id].relationships.spouse.push({ id: person2Id, married_date: date })

    if (!personsDb[person2Id].relationships.spouse) {
      personsDb[person2Id].relationships.spouse = []
    }
    personsDb[person2Id].relationships.spouse.push({ id: person1Id, married_date: date })

    savePerson(personsDb[person1Id])
    savePerson(personsDb[person2Id])
  }, [savePerson])

  // Mark divorce
  const markDivorce = useCallback((person1Id, person2Id) => {
    const updateSpouse = (person) => {
      const idx = person.relationships.spouse?.findIndex(s => s.id === person2Id)
      if (idx !== undefined && idx !== -1) {
        person.relationships.spouse[idx].divorced = true
        person.relationships.spouse[idx].divorce_date = new Date().toLocaleDateString('ru-RU')
      }
    }
    if (personsDb[person1Id]) updateSpouse(personsDb[person1Id])
    if (personsDb[person2Id]) updateSpouse(personsDb[person2Id])

    if (personsDb[person1Id]) savePerson(personsDb[person1Id])
    if (personsDb[person2Id]) savePerson(personsDb[person2Id])
  }, [savePerson])

  // Add node to React Flow
  const addNode = useCallback((person, position) => {
    const newNode = {
      id: person.id,
      type: 'person',
      position: position || { x: Math.random() * 400 + 100, y: Math.random() * 300 + 100 },
      data: {
        person,
        onEdit: (p) => { setSelectedId(p.id); setModalOpen('edit') },
        onAddChild: handleAddChild,
        onAddSpouse: handleAddSpouse,
        onDelete: handleDelete,
        onContextMenu: handleContextMenu,
        searchQuery
      }
    }
    setNodes(nds => {
      const exists = nds.find(n => n.id === person.id)
      if (exists) {
        return nds.map(n => n.id === person.id ? { ...n, data: { ...n.data, person } } : n)
      }
      return [...nds, newNode]
    })
  }, [setNodes, handleAddChild, handleAddSpouse, handleDelete, handleContextMenu, searchQuery])

  // Add edge
  const addEdgeConnection = useCallback((connection) => {
    setEdges(eds => addEdge({
      ...connection,
      type: 'smoothstep',
      markerEnd: { type: MarkerType.ArrowClosed }
    }, eds))
  }, [setEdges])

  // Handlers for node actions
  const handleAddChild = useCallback((parentId) => {
    setSelectedId(parentId)
    setModalOpen('add-child')
  }, [])

  const handleAddSpouse = useCallback((personId) => {
    setSelectedId(personId)
    setModalOpen('add-spouse')
  }, [])

  const handleDelete = useCallback((id) => {
    if (confirm('Удалить этого человека?')) {
      deletePerson(id)
      setSelectedId(null)
      showToast('Удалено', 'info')
    }
  }, [deletePerson, showToast])

  // Context menu handler
  const handleContextMenu = useCallback((event, person) => {
    event.preventDefault()
    setContextMenu({
      x: event.clientX,
      y: event.clientY,
      person
    })
  }, [])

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

  // Handle nodes change
  useEffect(() => {
    loadPersons()
  }, [loadPersons])

  // Update nodes when persons change
  useEffect(() => {
    const newNodes = personsToNodes(persons)
    const newEdges = personsToEdges(persons)

    setNodes(nds => {
      const positionMap = {}
      nds.forEach(n => { positionMap[n.id] = n.position })

      return newNodes.map(n => ({
        ...n,
        position: positionMap[n.id] || n.position,
        data: {
          ...n.data,
          onEdit: (p) => { setSelectedId(p.id); setModalOpen('edit') },
          onAddChild: handleAddChild,
          onAddSpouse: handleAddSpouse,
          onDelete: handleDelete,
          onContextMenu: handleContextMenu,
          searchQuery
        }
      }))
    })

    setEdges(newEdges)
  }, [persons, personsToNodes, personsToEdges, setNodes, setEdges, handleAddChild, handleAddSpouse, handleDelete, handleContextMenu, searchQuery])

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
  const handleExportMd = () => {
    const { default: JSZip } = window.JSZip
    if (!JSZip) {
      // Load JSZip dynamically
      const script = document.createElement('script')
      script.src = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js'
      script.onload = () => performExport()
      document.head.appendChild(script)
    } else {
      performExport()
    }

    function performExport() {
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
          personsDb = { ...personsDb, ...imported.persons }
          saveToStorage(personsDb)
          setPersons({ ...personsDb })
        }
        if (imported.nodes) {
          saveNodesToStorage(imported.nodes)
          setNodes(imported.nodes.map(n => ({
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
                    const m = l.match(/mother:\s*"?([^"]+)"?/)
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
                personsDb[data.id] = {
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
                count++
              }
            } catch (err) {
              console.warn('Failed to parse:', name, err)
            }
          })
        })

        Promise.all(promises).then(() => {
          saveToStorage(personsDb)
          setPersons({ ...personsDb })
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
          onAddPlouse={(id) => { setSelectedId(id); setModalOpen('add-spouse') }}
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

      <main className="main-content" ref={reactFlowWrapper}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onInit={setReactFlowInstance}
          nodeTypes={nodeTypes}
          onNodeDragStop={onNodeDragStop}
          onDoubleClick={onDoubleClick}
          fitView
          fitViewOptions={{ padding: 0.2 }}
          minZoom={0.1}
          maxZoom={2}
          defaultEdgeOptions={{
            type: 'smoothstep',
          }}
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
        <PersonModal
          mode="create"
          parentId={selectedId}
          parentGender={selectedPerson.gender}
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
            linkSpouse(selectedId, spouse.id)

            const personNode = nodes.find(n => n.id === selectedId)
            const spouses = (selectedPerson.relationships?.spouse || []).length
            const position = {
              x: (personNode?.position?.x || 300) + 250 + (spouses * 50),
              y: (personNode?.position?.y || 100) - 30
            }

            addNode(spouse, position)

            addEdgeConnection({
              source: selectedId,
              target: spouse.id
            })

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
          {!isCreate && onDelete && (
            <button className="btn btn-danger" onClick={onDelete}>Удалить</button>
          )}
          <button className="btn" onClick={onClose}>Отмена</button>
        </div>
      </div>
    </div>
  )
}

window.personsDb = personsDb
export { App as default }
