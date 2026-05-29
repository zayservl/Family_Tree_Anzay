import React, { useState, useEffect, useCallback } from 'react'
import './App.css'

// Generate UUID
const generateId = () => {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16)
  })
}

// Format date for display
const formatDate = (date) => {
  if (!date) return 'н.в.'
  return date
}

// Generate initials from name
const getInitials = (name) => {
  return name.split(' ').map(p => p[0]).join('').substring(0, 2).toUpperCase()
}

// Gender emoji
const getGenderEmoji = (gender) => gender === 'female' ? '♀' : '♂'

// Generate spouse label
const getSpouseLabel = (person) => {
  return person.gender === 'female' ? '⚭' : '⚭'
}

// Parse markdown file to person object
const parsePerson = (content) => {
  const fmMatch = content.match(/^---\n([\s\S]*?)\n---/)
  if (!fmMatch) return null
  
  const fmLines = fmMatch[1].split('\n')
  const data = {}
  
  let currentKey = null
  let currentArray = null
  let arrayValues = []
  
  for (const line of fmLines) {
    const colonIdx = line.indexOf(':')
    if (colonIdx > 0) {
      const key = line.substring(0, colonIdx).trim()
      const value = line.substring(colonIdx + 1).trim()
      
      if (value === '' || value === '[' || value === ']') continue
      
      if (value === '-') {
        currentArray = key
        arrayValues = []
      } else if (currentArray === key && value.includes(':')) {
        arrayValues.push(value.replace(/^-\s*/, ''))
      } else {
        if (currentArray) {
          data[currentArray] = arrayValues
          currentArray = null
          arrayValues = []
        }
        if (value === 'true') data[key] = true
        else if (value === 'false') data[key] = false
        else if (value === 'null') data[key] = null
        else data[key] = value.replace(/^["']|["']$/g, '')
      }
      currentKey = key
    }
  }
  
  const descriptionMatch = content.match(/---\n[\s\S]*?\n---\n([\s\S]*)$/)
  if (descriptionMatch) {
    data.description = descriptionMatch[1].trim()
  }
  
  return data
}

// Serialize person object to markdown
const serializePerson = (person) => {
  let fm = '---\n'
  for (const [key, value] of Object.entries(person)) {
    if (value === null || value === undefined) continue
    if (key === 'description') continue
    if (Array.isArray(value)) {
      fm += `${key}:\n`
      value.forEach(v => {
        fm += `  - "${v}"\n`
      })
    } else if (typeof value === 'object') {
      fm += `${key}:\n`
      for (const [subKey, subVal] of Object.entries(value)) {
        if (Array.isArray(subVal)) {
          fm += `  ${subKey}:\n`
          subVal.forEach(v => {
            fm += `    - id: "${v.id}"\n`
            if (v.married_date) fm += `      married_date: "${v.married_date}"\n`
            if (v.divorced) fm += `      divorced: true\n`
            if (v.divorce_date) fm += `      divorce_date: "${v.divorce_date}"\n`
          })
        }
      }
    } else {
      fm += `${key}: "${value}"\n`
    }
  }
  fm += '---\n'
  if (person.description) {
    fm += person.description
  }
  return fm
}

// LocalStorage persistence
const STORAGE_KEY = 'family_tree_anzay'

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

// Export all data as ZIP of .md files
const exportToMd = (personsDb) => {
  const files = {}
  Object.values(personsDb).forEach(person => {
    const filename = `${person.id}.md`
    files[filename] = serializePerson(person)
  })
  return files
}

// Import from .md files
const importFromMd = (files) => {
  const persons = {}
  Object.entries(files).forEach(([filename, content]) => {
    if (filename.endsWith('.md')) {
      const person = parsePerson(content)
      if (person && person.id) {
        persons[person.id] = person
      }
    }
  })
  return persons
}

// In-memory storage
let personsDb = {}

function App() {
  const [persons, setPersons] = useState({})
  const [selectedId, setSelectedId] = useState(null)
  const [modalOpen, setModalOpen] = useState(null)
  const [loading, setLoading] = useState(false)
  const [toast, setToast] = useState(null)
  
  // Show toast message
  const showToast = useCallback((message, type = 'info') => {
    setToast({ message, type })
    setTimeout(() => setToast(null), 3000)
  }, [])
  
  // Load persons from localStorage
  const loadPersons = useCallback(() => {
    const stored = loadFromStorage()
    personsDb = stored
    setPersons({ ...personsDb })
  }, [])
  
  // Save person to storage
  const savePerson = useCallback((person) => {
    personsDb[person.id] = person
    saveToStorage(personsDb)
    setPersons({ ...personsDb })
  }, [])
  
  // Delete person
  const deletePerson = useCallback((id) => {
    delete personsDb[id]
    // Remove from parent's children/spouse
    Object.values(personsDb).forEach(p => {
      if (p.relationships?.spouse) {
        p.relationships.spouse = p.relationships.spouse.filter(s => s.id !== id)
      }
      if (p.relationships?.children) {
        p.relationships.children = p.relationships.children.filter(c => c !== id)
      }
      if (p.father?.id === id) p.father = null
      if (p.mother?.id === id) p.mother = null
    })
    saveToStorage(personsDb)
    setPersons({ ...personsDb })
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
    
    // Link to parent if specified
    if (data.parentId) {
      const parent = personsDb[data.parentId]
      if (parent) {
        if (!parent.relationships) parent.relationships = {}
        if (!parent.relationships.children) parent.relationships.children = []
        parent.relationships.children.push(id)
        
        // Set father/mother based on parent's gender
        if (!person.relationships) person.relationships = {}
        if (data.parentGender === 'male') {
          person.relationships.father = { id: data.parentId }
        } else {
          person.relationships.mother = { id: data.parentId }
        }
        
        // If parent has spouse, link to it too
        if (parent.relationships.spouse?.length > 0) {
          const spouseId = parent.relationships.spouse[0].id
          const spouse = personsDb[spouseId]
          if (spouse) {
            const spouseGender = spouse.gender
            if (!person.relationships.father && spouseGender === 'male') {
              person.relationships.father = { id: spouseId }
            } else if (!person.relationships.mother && spouseGender === 'female') {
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
    
    // Add spouse to person1
    if (!personsDb[person1Id].relationships.spouse) {
      personsDb[person1Id].relationships.spouse = []
    }
    personsDb[person1Id].relationships.spouse.push({
      id: person2Id,
      married_date: date
    })
    
    // Add spouse to person2
    if (!personsDb[person2Id].relationships.spouse) {
      personsDb[person2Id].relationships.spouse = []
    }
    personsDb[person2Id].relationships.spouse.push({
      id: person1Id,
      married_date: date
    })
    
    savePerson(personsDb[person1Id])
    savePerson(personsDb[person2Id])
  }, [savePerson])
  
  // Mark divorce between two persons
  const markDivorce = useCallback((person1Id, person2Id, divorceDate) => {
    // Update person1's spouse list
    const spouse1 = personsDb[person1Id]?.relationships?.spouse
    if (spouse1) {
      const idx = spouse1.findIndex(s => s.id === person2Id)
      if (idx !== -1) {
        spouse1[idx].divorced = true
        spouse1[idx].divorce_date = divorceDate || new Date().toLocaleDateString('ru-RU')
      }
    }
    
    // Update person2's spouse list
    const spouse2 = personsDb[person2Id]?.relationships?.spouse
    if (spouse2) {
      const idx = spouse2.findIndex(s => s.id === person1Id)
      if (idx !== -1) {
        spouse2[idx].divorced = true
        spouse2[idx].divorce_date = divorceDate || new Date().toLocaleDateString('ru-RU')
      }
    }
    
    savePerson(personsDb[person1Id])
    savePerson(personsDb[person2Id])
  }, [savePerson])
  
  // Get family members for display
  const getRelation = (person, type) => {
    if (!person?.relationships?.[type]) return null
    const ref = person.relationships[type]
    if (Array.isArray(ref)) {
      if (ref.length === 0) return null
      return personsDb[ref[0].id] || null
    }
    if (ref?.id) return personsDb[ref.id] || null
    return null
  }
  
  const getSpouses = (person) => {
    if (!person?.relationships?.spouse) return []
    return person.relationships.spouse
      .map(s => ({ ...s, person: personsDb[s.id] }))
      .filter(s => s.person)
  }
  
  const getChildren = (person) => {
    if (!person?.relationships?.children) return []
    return person.relationships.children
      .map(id => personsDb[id])
      .filter(Boolean)
  }
  
  // Build tree structure for visualization
  const buildTree = () => {
    const roots = Object.values(persons).filter(p => {
      if (!p.relationships) return true
      return !p.relationships.father && !p.relationships.mother && 
             (!p.relationships.spouse || p.relationships.spouse.length === 0)
    })
    return roots
  }
  
  // Export all as JSON
  const handleExportJson = () => {
    const dataStr = JSON.stringify(personsDb, null, 2)
    const blob = new Blob([dataStr], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `family_tree_${new Date().toISOString().split('T')[0]}.json`
    a.click()
    URL.revokeObjectURL(url)
    showToast('Дерево экспортировано в JSON', 'success')
  }
  
  // Import from JSON
  const handleImportJson = (event) => {
    const file = event.target.files?.[0]
    if (!file) return
    
    const reader = new FileReader()
    reader.onload = (e) => {
      try {
        const imported = JSON.parse(e.target.result)
        personsDb = { ...personsDb, ...imported }
        saveToStorage(personsDb)
        setPersons({ ...personsDb })
        showToast(`Импортировано ${Object.keys(imported).length} персон`, 'success')
      } catch (err) {
        showToast('Ошибка импорта файла', 'error')
      }
    }
    reader.readAsText(file)
    event.target.value = ''
  }
  
  // Render tree recursively
  const renderTreeNode = (person, level = 0) => {
    if (!person) return null
    const children = getChildren(person)
    const spouses = getSpouses(person)
    
    return (
      <div key={person.id} className="tree-branch">
        <div 
          className={`node-card ${selectedId === person.id ? 'selected' : ''}`}
          onClick={() => setSelectedId(person.id)}
        >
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
          </div>
          <div className="node-gender">{getGenderEmoji(person.gender)}</div>
        </div>
        
        {/* Spouses */}
        {spouses.length > 0 && (
          <div className="spouse-row">
            <span className="spouse-connector">⚭</span>
            {spouses.map(spouse => (
              <div 
                key={spouse.id} 
                className={`node-card spouse-card ${selectedId === spouse.id ? 'selected' : ''}`}
                onClick={(e) => { e.stopPropagation(); setSelectedId(spouse.id); }}
              >
                {spouse.divorced && <span className="divorced-badge">⚭✕</span>}
                <div className="node-photo">
                  {spouse.person.photo_main ? (
                    <img src={spouse.person.photo_main} alt={spouse.person.full_name} />
                  ) : (
                    <div className="initials">{getInitials(spouse.person.full_name)}</div>
                  )}
                </div>
                <div className="node-info">
                  <div className="node-name">{spouse.person.full_name}</div>
                  <div className="node-dates">
                    {spouse.person.birth_date || '?'} — {spouse.person.death_date || 'н.в.'}
                  </div>
                </div>
                <div className="node-gender">{getGenderEmoji(spouse.person.gender)}</div>
              </div>
            ))}
          </div>
        )}
        
        {/* Children */}
        {children.length > 0 && (
          <>
            <div className="tree-connector" />
            <div className="tree-level">
              {children.map(child => renderTreeNode(child, level + 1))}
            </div>
          </>
        )}
      </div>
    )
  }
  
  useEffect(() => {
    loadPersons()
  }, [loadPersons])
  
  const selectedPerson = selectedId ? personsDb[selectedId] : null
  
  return (
    <div className="app">
      {toast && (
        <div className={`toast toast-${toast.type}`}>
          {toast.message}
        </div>
      )}
      
      <header className="header">
        <h1>🌳 Family Tree Anzay</h1>
        <div className="toolbar">
          <button 
            className="btn"
            onClick={() => setModalOpen('create-root')}
          >
            + Корень
          </button>
          {selectedPerson && (
            <>
              <button 
                className="btn"
                onClick={() => setModalOpen('add-child')}
              >
                + Ребёнок
              </button>
              <button 
                className="btn"
                onClick={() => setModalOpen('add-spouse')}
              >
                + Супруг(а)
              </button>
              <button 
                className="btn btn-edit"
                onClick={() => setModalOpen('edit')}
              >
                ✏️
              </button>
            </>
          )}
          <div className="toolbar-divider" />
          <button className="btn" onClick={handleExportJson} title="Экспорт JSON">
            📤
          </button>
          <label className="btn" title="Импорт JSON">
            📥
            <input 
              type="file" 
              accept=".json" 
              onChange={handleImportJson} 
              style={{ display: 'none' }} 
            />
          </label>
        </div>
      </header>
      
      <main className="main-content">
        <div className="tree-container">
          {Object.keys(persons).length === 0 ? (
            <div className="empty-tree">
              <h2>🌳 Древо пусто</h2>
              <p>Начните с добавления первого человека</p>
              <button 
                className="btn btn-primary"
                onClick={() => setModalOpen('create-root')}
              >
                + Добавить первого родственника
              </button>
            </div>
          ) : (
            <div className="tree-wrapper">
              {buildTree().map(root => renderTreeNode(root))}
            </div>
          )}
        </div>
      </main>
      
      {/* Create Root Modal */}
      {modalOpen === 'create-root' && (
        <PersonModal 
          mode="create"
          onClose={() => setModalOpen(null)}
          onSave={(data) => {
            const p = createPerson(data)
            setSelectedId(p.id)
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
            savePerson({ ...selectedPerson, ...data })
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
          }}
        />
      )}
    </div>
  )
}

// Person Modal Component
function PersonModal({ mode, person, parentId, parentGender, spouseOf, onClose, onSave, onDelete, onMarkDivorce }) {
  const [form, setForm] = useState(person ? { ...person } : {
    full_name: '',
    gender: 'male',
    birth_date: '',
    death_date: '',
    description: '',
    photo_main: ''
  })
  
  const [newComment, setNewComment] = useState('')
  const [newFact, setNewFact] = useState('')
  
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
          {/* Photo Preview */}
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
          
          {/* Photo Gallery */}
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
          
          {/* Relationships Block - only in edit mode */}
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
                          <button 
                            className="btn-micro" 
                            onClick={() => onMarkDivorce(s.id)}
                            title="Отметить развод"
                          >
                            ⚭✕
                          </button>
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
                      <span key={id} className="rel-name">
                        {personsDb[id]?.full_name || '?'}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
          
          {/* Comments - only in edit mode */}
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
          <button 
            className="btn btn-primary"
            onClick={handleSave}
            disabled={!form.full_name}
          >
            {isCreate ? 'Создать' : 'Сохранить'}
          </button>
          {!isCreate && onDelete && (
            <button 
              className="btn btn-danger"
              onClick={onDelete}
            >
              Удалить
            </button>
          )}
          <button className="btn" onClick={onClose}>
            Отмена
          </button>
        </div>
      </div>
    </div>
  )
}

// Make personsDb accessible in modal
window.personsDb = personsDb

export default App