import React from 'react'
import { Handle, Position } from '@xyflow/react'

function MarriageNode({ data }) {
  const { marriage } = data

  return (
    <div className="marriage-node">
      <Handle type="target" position={Position.Left} className="handle marriage-handle-left" />

      <div className="marriage-content">
        <div className="marriage-ring">⚭</div>
        <div className="marriage-date">
          {marriage?.marriedDate || '?'}
          {marriage?.divorced && <span className="divorced-mark"> ✕</span>}
        </div>
        {marriage?.spouse1Id && marriage?.spouse2Id && (
          <div className="marriage-ids" title={`${marriage.spouse1Id} ⚭ ${marriage.spouse2Id}`}>
          </div>
        )}
      </div>

      <Handle type="source" position={Position.Right} className="handle marriage-handle-right" />
      <Handle type="source" position={Position.Bottom} className="handle marriage-handle-bottom" />
    </div>
  )
}

export default MarriageNode