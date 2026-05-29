import React, { createContext, useContext, useState, useCallback, useRef } from 'react'

const FamilyTreeContext = createContext(null)

export const generateId = () => {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16)
  })
}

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

export const loadNodesFromStorage = () => {
  try {
    const data = localStorage.getItem(NODES_KEY)
    return data ? JSON.parse(data) : null
  } catch (e) {
    return null
  }
}

export const saveNodesToStorage = (nodes) => {
  try {
    localStorage.setItem(NODES_KEY, JSON.stringify(nodes))
  } catch (e) {}
}

export const loadEdgesFromStorage = () => {
  try {
    const data = localStorage.getItem(EDGES_KEY)
    return data ? JSON.parse(data) : null
  } catch (e) {
    return null
  }
}

export const saveEdgesToStorage = (edges) => {
  try {
    localStorage.setItem(EDGES_KEY, JSON.stringify(edges))
  } catch (e) {}
}

export const serializePersonToMd = (person) => {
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
    } else {
      fm += `  spouse: []\n`
    }
    if (person.relationships.father) {
      fm += `  father: "${person.relationships.father.id}"\n`
    } else {
      fm += `  father: null\n`
    }
    if (person.relationships.mother) {
      fm += `  mother: "${person.relationships.mother.id}"\n`
    } else {
      fm += `  mother: null\n`
    }
    if (person.relationships.children?.length > 0) {
      fm += `  children:\n`
      person.relationships.children.forEach(cid => {
        fm += `    - "${cid}"\n`
      })
    } else {
      fm += `  children: []\n`
    }
  }
  fm += '---\n'
  return fm
}

export const downloadPersonAsMd = (person) => {
  const content = serializePersonToMd(person)
  const blob = new Blob([content], { type: 'text/markdown' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${person.id}.md`
  a.click()
  URL.revokeObjectURL(url)
}

export const parseMdToPerson = (content, filename) => {
  try {
    const fmMatch = content.match(/^---\n([\s\S]*?)\n---/)
    if (!fmMatch) return null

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
          } else if (value === '[]') {
            data[currentKey] = []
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

    const relMatch = content.match(/relationships:\s*\n([\s\S]*?)(?=\n---|$)/)
    if (relMatch) {
      const relContent = relMatch[1]
      data.relationships = { spouse: [], father: null, mother: null, children: [] }

      const spouseMatch = relContent.match(/spouse:\s*\n([\s\S]*?)(?=father:|mother:|children:|$)/)
      if (spouseMatch) {
        const spouseLines = spouseMatch[1].split('\n')
        let currentSpouse = null
        spouseLines.forEach(l => {
          if (l.match(/^\s+-\s+id:/)) {
            const m = l.match(/id:\s*"?([^"]+)"?/)
            if (m) {
              currentSpouse = { id: m[1] }
              data.relationships.spouse.push(currentSpouse)
            }
          } else if (currentSpouse && l.match(/^\s+married_date:/)) {
            const m = l.match(/married_date:\s*"?([^"]+)"?/)
            if (m) currentSpouse.married_date = m[1]
          } else if (currentSpouse && l.match(/^\s+divorced:/)) {
            currentSpouse.divorced = true
          } else if (currentSpouse && l.match(/^\s+divorce_date:/)) {
            const m = l.match(/divorce_date:\s*"?([^"]+)"?/)
            if (m) currentSpouse.divorce_date = m[1]
          }
        })
      }

      const fatherMatch = relContent.match(/father:\s*"?([^"]+)"?/)
      if (fatherMatch && fatherMatch[1] !== 'null') data.relationships.father = { id: fatherMatch[1] }

      const motherMatch = relContent.match(/mother:\s*"?([^"]+)"?/)
      if (motherMatch && motherMatch[1] !== 'null') data.relationships.mother = { id: motherMatch[1] }

      const childrenMatch = relContent.match(/children:\s*\n([\s\S]*)/)
      if (childrenMatch) {
        const childLines = childrenMatch[1].split('\n').filter(l => l.includes('-'))
        childLines.forEach(l => {
          const m = l.match(/- "([^"]+)"/)
          if (m) data.relationships.children.push(m[1])
        })
      }
    } else {
      data.relationships = { spouse: [], father: null, mother: null, children: [] }
    }

    if (!data.id || !data.full_name) return null

    return {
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
  } catch (e) {
    console.error('Failed to parse MD:', e)
    return null
  }
}

export function FamilyTreeProvider({ children }) {
  const [personsDb, setPersonsDb] = useState({})
  const [marriageNodes, setMarriageNodes] = useState([])
  const [isSaving, setIsSaving] = useState(false)
  const [lastSaveTime, setLastSaveTime] = useState(null)
  const [fsStatus, setFsStatus] = useState('idle') // 'idle' | 'requesting' | 'granted' | 'denied'

  const loadPersons = useCallback(() => {
    const stored = loadFromStorage()
    setPersonsDb(stored)
    try {
      const marriagesStored = localStorage.getItem('family_tree_marriage_nodes')
      if (marriagesStored) {
        setMarriageNodes(JSON.parse(marriagesStored))
      }
    } catch (e) {}
  }, [])

  const directoryHandleRef = useRef(null)
  const pendingSaveRef = useRef(null)

  const savePersonToFile = useCallback(async (person) => {
    if (!directoryHandleRef.current) return false
    try {
      const personsHandle = await directoryHandleRef.current.getDirectoryHandle('tree', { create: true })
      const filesHandle = await personsHandle.getDirectoryHandle('persons', { create: true })
      const fileHandle = await filesHandle.getFileHandle(`${person.id}.md`, { create: true })
      const writable = await fileHandle.createWritable()
      const content = serializePersonToMd(person)
      await writable.write(content)
      await writable.close()
      console.log('[FS] Saved:', person.id, person.full_name)
      return true
    } catch (e) {
      console.error('[FS] Failed to save:', e)
      return false
    }
  }, [])

  const saveAllPersonsToFiles = useCallback(async (db) => {
    if (!directoryHandleRef.current) return 0
    let saved = 0
    for (const person of Object.values(db)) {
      const success = await savePersonToFile(person)
      if (success) saved++
    }
    return saved
  }, [savePersonToFile])

  const requestDirectoryAccess = useCallback(async () => {
    if (!('showDirectoryPicker' in window)) {
      console.warn('File System Access API not supported')
      setFsStatus('denied')
      return false
    }

    setFsStatus('requesting')
    try {
      directoryHandleRef.current = await window.showDirectoryPicker({
        mode: 'readwrite',
        startIn: 'documents'
      })
      try {
        localStorage.setItem('family_tree_dir_handle', 'granted')
      } catch (e) {}
      setFsStatus('granted')

      // Save any pending persons
      if (pendingSaveRef.current) {
        const person = pendingSaveRef.current
        pendingSaveRef.current = null
        await savePersonToFile(person)
      }

      return true
    } catch (e) {
      if (e.name !== 'AbortError') {
        console.error('Failed to get directory access:', e)
        setFsStatus('denied')
      } else {
        setFsStatus('idle')
      }
      return false
    }
  }, [savePersonToFile])

  const hasDirectoryAccess = useCallback(() => {
    try {
      return localStorage.getItem('family_tree_dir_handle') === 'granted'
    } catch (e) {
      return false
    }
  }, [])

  const savePerson = useCallback(async (person) => {
    setIsSaving(true)

    // Update localStorage first (always)
    setPersonsDb(prev => {
      const updated = { ...prev, [person.id]: person }
      saveToStorage(updated)
      return updated
    })

    // Try to save to file system if access already granted
    if (directoryHandleRef.current) {
      try {
        await savePersonToFile(person)
        setLastSaveTime(new Date().toLocaleTimeString('ru-RU'))
      } catch (e) {
        console.warn('[FS] Auto-save failed:', e)
      }
    }

    setIsSaving(false)
  }, [savePersonToFile])

  const deletePerson = useCallback((id) => {
    setPersonsDb(prev => {
      const updated = { ...prev }
      delete updated[id]
      Object.values(updated).forEach(p => {
        if (p.relationships?.spouse) {
          p.relationships.spouse = p.relationships.spouse.filter(s => s.id !== id)
        }
        if (p.relationships?.children) {
          p.relationships.children = p.relationships.children.filter(c => c !== id)
        }
        if (p.relationships?.father?.id === id) p.relationships.father = null
        if (p.relationships?.mother?.id === id) p.relationships.mother = null
      })
      saveToStorage(updated)
      return updated
    })
  }, [])

  const linkSpouse = useCallback((person1Id, person2Id) => {
    const date = new Date().toLocaleDateString('ru-RU')

    setPersonsDb(prev => {
      const updated = { ...prev }

      if (!updated[person1Id].relationships.spouse) {
        updated[person1Id].relationships.spouse = []
      }
      updated[person1Id].relationships.spouse.push({ id: person2Id, married_date: date })

      if (!updated[person2Id].relationships.spouse) {
        updated[person2Id].relationships.spouse = []
      }
      updated[person2Id].relationships.spouse.push({ id: person1Id, married_date: date })

      saveToStorage(updated)
      return updated
    })
  }, [])

  const markDivorce = useCallback((person1Id, person2Id) => {
    setPersonsDb(prev => {
      const updated = { ...prev }
      const updateSpouse = (personId) => {
        const idx = updated[personId]?.relationships.spouse?.findIndex(s => s.id === person2Id)
        if (idx !== undefined && idx !== -1) {
          updated[personId].relationships.spouse[idx].divorced = true
          updated[personId].relationships.spouse[idx].divorce_date = new Date().toLocaleDateString('ru-RU')
        }
      }
      updateSpouse(person1Id)
      updateSpouse(person2Id)
      saveToStorage(updated)
      return updated
    })
  }, [])

  const createMarriageNode = useCallback((spouse1Id, spouse2Id, marriedDate) => {
    const marriageId = `marriage-${generateId()}`
    const marriageNode = {
      id: marriageId,
      type: 'marriage',
      position: { x: 0, y: 0 },
      data: {
        marriage: {
          id: marriageId,
          spouse1Id,
          spouse2Id,
          marriedDate,
          divorced: false,
          divorceDate: null
        }
      }
    }
    setMarriageNodes(prev => {
      const updated = [...prev, marriageNode]
      try {
        localStorage.setItem('family_tree_marriage_nodes', JSON.stringify(updated))
      } catch (e) {}
      return updated
    })
    return marriageNode
  }, [])

  const getMarriagesForPerson = useCallback((personId) => {
    return marriageNodes.filter(m =>
      m.data?.marriage?.spouse1Id === personId || m.data?.marriage?.spouse2Id === personId
    )
  }, [marriageNodes])

  const loadMarriageNodes = useCallback(() => {
    try {
      const stored = localStorage.getItem('family_tree_marriage_nodes')
      if (stored) {
        setMarriageNodes(JSON.parse(stored))
      }
    } catch (e) {}
  }, [])

  const value = {
    personsDb,
    setPersonsDb,
    loadPersons,
    savePerson,
    deletePerson,
    linkSpouse,
    markDivorce,
    marriageNodes,
    createMarriageNode,
    getMarriagesForPerson,
    loadMarriageNodes,
    requestDirectoryAccess,
    hasDirectoryAccess,
    savePersonToFile,
    saveAllPersonsToFiles,
    directoryHandle: directoryHandleRef,
    isSaving,
    lastSaveTime,
    fsStatus,
  }

  return (
    <FamilyTreeContext.Provider value={value}>
      {children}
    </FamilyTreeContext.Provider>
  )
}

export function useFamilyTree() {
  const context = useContext(FamilyTreeContext)
  if (!context) {
    throw new Error('useFamilyTree must be used within FamilyTreeProvider')
  }
  return context
}