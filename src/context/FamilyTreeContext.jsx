import React, { createContext, useContext, useState, useCallback, useRef } from 'react'

const FamilyTreeContext = createContext(null)

// Generate UUID
export const generateId = () => {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16)
  })
}

// LocalStorage keys
const STORAGE_KEY = 'family_tree_anzay_v2'
const NODES_KEY = 'family_tree_anzay_nodes'
const EDGES_KEY = 'family_tree_anzay_edges'

// Load from localStorage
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

// Serialize person to .md content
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

export function FamilyTreeProvider({ children }) {
  const [personsDb, setPersonsDb] = useState({})

  // Load persons from localStorage
  const loadPersons = useCallback(() => {
    const stored = loadFromStorage()
    setPersonsDb(stored)
  }, [])

  // Save person to storage
  const savePerson = useCallback((person) => {
    setPersonsDb(prev => {
      const updated = { ...prev, [person.id]: person }
      saveToStorage(updated)
      return updated
    })
  }, [])

  // Delete person
  const deletePerson = useCallback((id) => {
    setPersonsDb(prev => {
      const updated = { ...prev }
      delete updated[id]
      // Clean up relationships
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

  // Link spouse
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

  // Mark divorce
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

  const value = {
    personsDb,
    setPersonsDb,
    loadPersons,
    savePerson,
    deletePerson,
    linkSpouse,
    markDivorce,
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