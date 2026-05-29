import React, { useState, useEffect } from 'react'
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

// In-memory storage (simulated - in real app would use IndexedDB or localStorage)
let personsDb = {}

function App() {
  const [persons, setPersons] = useState({})
  const [selectedId, setSelectedId] = useState(null)
  const [modalOpen, setModalOpen] = useState(null)
  const [loading, setLoading] = useState(false)
  
  // Load persons from storage
  const loadPersons = () => {
    // In demo mode use in-memory storage
    setPersons({ ...personsDb })
  }
  
  // Save person to storage
  const savePerson = (person) => {
    personsDb[person.id] = person
    setPersons({ ...personsDb })
  }
  
  // Delete person
  const deletePerson = (id) => {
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
    setPersons({ ...personsDb })
  }
  
  // Create new person
  const createPerson = (data) => {
    const id = generateId()
    const person = {
      id,
      full_name: data.full_name || 'Новый родственник',
      gender: data.gender || 'male',
      birth_date: data.birth_date || '',
      death_date: null,
      photo_main: null,
      photos: [],
      description: '',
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
        
        if (data.parentGender === 'male') {
          parent.relationships.children.push(id)
        } else if (data.parentGender === 'female') {
          parent.relationships.children.push(id)
        } else {
          parent.relationships.children.push(id)
        }
        
        // Set father/mother based on parent's gender
        if (data.parentGender === 'male') {
          if (!person.relationships) person.relationships = {}
          person.relationships.father = { id: data.parentId }
        } else {
          if (!person.relationships) person.relationships = {}
          person.relationships.mother = { id: data.parentId }
        }
        
        // If parent has spouse, link to it too
        if (parent.relationships.spouse?.length > 0) {
          const spouseId = parent.relationships.spouse[0].id
          const spouse = personsDb[spouseId]
          if (spouse) {
            const spouseGender = spouse.gender
            if (spouseGender === 'male') {
              if (!person.relationships.father) person.relationships.father = { id: spouseId }
            } else {
              if (!person.relationships.mother) person.relationships.mother = { id: spouseId }
            }
          }
        }
        
        savePerson(parent)
        savePerson(person)
      }
    }
    
    return person
  }
  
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
      .map(s => personsDb[s.id])
      .filter(Boolean)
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
              getInitials(person.full_name)
            )}
          </div>
          <div className="node-name">{person.full_name}</div>
          <div className="node-dates">
            {person.birth_date} — {person.death_date || 'н.в.'}
          </div>
          <div className="node-gender">{getGenderEmoji(person.gender)}</div>
        </div>
        
        {/* Spouses */}
        {spouses.length > 0 && (
          <div className="spouse-connector">
            <span className="spouse-label">⚭</span>
            {spouses.map(spouse => (
              <div key={spouse.id} className="spouse-pair">
                <div 
                  className={`node-card ${selectedId === spouse.id ? 'selected' : ''}`}
                  onClick={() => setSelectedId(spouse.id)}
                  style={{ width: 160 }}
                >
                  <div className="node-photo">
                    {spouse.photo_main ? (
                      <img src={spouse.photo_main} alt={spouse.full_name} />
                    ) : (
                      getInitials(spouse.full_name)
                    )}
                  </div>
                  <div className="node-name">{spouse.full_name}</div>
                  <div className="node-dates">
                    {spouse.birth_date} — {spouse.death_date || 'н.в.'}
                  </div>
                  <div className="node-gender">{getGenderEmoji(spouse.gender)}</div>
                </div>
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
  }, [])
  
  const selectedPerson = selectedId ? personsDb[selectedId] : null
  
  return (
    <div className="app">
      <header className="header">
        <h1>🌳 Family Tree Anzay</h1>
        <div className="toolbar">
          <button 
            className="btn"
            onClick={() => setModalOpen('create-root')}
          >
            + Добавить корень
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
                className="btn"
                onClick={() => setModalOpen('edit')}
              >
                ✏️ Редактировать
              </button>
            </>
          )}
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
            // Link as spouse
            if (!personsDb[selectedId].relationships.spouse) {
              personsDb[selectedId].relationships.spouse = []
            }
            personsDb[selectedId].relationships.spouse.push({
              id: spouse.id,
              married_date: new Date().toLocaleDateString('ru-RU')
            })
            savePerson(personsDb[selectedId])
            // Also update spouse's relationships
            if (!personsDb[spouse.id].relationships.spouse) {
              personsDb[spouse.id].relationships.spouse = []
            }
            personsDb[spouse.id].relationships.spouse.push({
              id: selectedId,
              married_date: new Date().toLocaleDateString('ru-RU')
            })
            savePerson(personsDb[spouse.id])
            setSelectedId(spouse.id)
            setModalOpen(null)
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
          }}
          onDelete={() => {
            deletePerson(selectedId)
            setSelectedId(null)
            setModalOpen(null)
          }}
        />
      )}
    </div>
  )
}

// Person Modal Component
function PersonModal({ mode, person, parentId, parentGender, spouseOf, onClose, onSave, onDelete }) {
  const [form, setForm] = useState(person ? { ...person } : {
    full_name: '',
    gender: 'male',
    birth_date: '',
    description: ''
  })
  
  const isCreate = mode === 'create'
  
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
          <button className="btn" onClick={onClose}>✕</button>
        </div>
        
        <div className="form-group">
          <label>ФИО *</label>
          <input
            type="text"
            value={form.full_name}
            onChange={e => setForm({ ...form, full_name: e.target.value })}
            placeholder="Иванов Иван Иванович"
          />
        </div>
        
        <div className="form-row">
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
          <div className="form-group">
            <label>Дата рождения</label>
            <input
              type="text"
              value={form.birth_date}
              onChange={e => setForm({ ...form, birth_date: e.target.value })}
              placeholder="01.01.1950"
            />
          </div>
        </div>
        
        {!isCreate && (
          <div className="form-group">
            <label>Дата смерти</label>
            <input
              type="text"
              value={form.death_date || ''}
              onChange={e => setForm({ ...form, death_date: e.target.value || null })}
              placeholder="01.01.2020 (пусто = жив)"
            />
          </div>
        )}
        
        <div className="form-group">
          <label>Описание</label>
          <textarea
            rows={4}
            value={form.description}
            onChange={e => setForm({ ...form, description: e.target.value })}
            placeholder="Биография, факты, история..."
          />
        </div>
        
        {!isCreate && person && (
          <>
            <div className="form-group">
              <label>Фото (URL)</label>
              <input
                type="text"
                value={form.photo_main || ''}
                onChange={e => setForm({ ...form, photo_main: e.target.value || null })}
                placeholder="https://example.com/photo.jpg"
              />
            </div>
            
            <div className="relationships">
              {person.relationships?.father && (
                <div className="rel-item">
                  <span className="rel-type">Отец</span>
                  <span className="rel-value">{personsDb[person.relationships.father.id]?.full_name || person.relationships.father.id}</span>
                </div>
              )}
              {person.relationships?.mother && (
                <div className="rel-item">
                  <span className="rel-type">Мать</span>
                  <span className="rel-value">{personsDb[person.relationships.mother.id]?.full_name || person.relationships.mother.id}</span>
                </div>
              )}
              {person.relationships?.spouse?.map((s, i) => (
                <div className="rel-item" key={i}>
                  <span className="rel-type">{s.divorced ? '⚭✕' : '⚭'}</span>
                  <span className="rel-value">
                    {personsDb[s.id]?.full_name || s.id}
                    {s.married_date && ` (с ${s.married_date})`}
                    {s.divorced && s.divorce_date && ` по ${s.divorce_date}`}
                  </span>
                </div>
              ))}
              {person.relationships?.children?.length > 0 && (
                <div className="rel-item">
                  <span className="rel-type">Дети</span>
                  <span className="rel-value">
                    {person.relationships.children.map(id => personsDb[id]?.full_name || id).join(', ')}
                  </span>
                </div>
              )}
            </div>
          </>
        )}
        
        <div className="modal-actions">
          <button 
            className="btn btn-primary"
            onClick={() => onSave(form)}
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
          <button 
            className="btn"
            onClick={onClose}
          >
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