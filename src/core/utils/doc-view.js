import __mod0_format from './format.js';

// 资料展示字段
const format = __mod0_format;

const STATUS_MAP = {
  ready: { text: '已解析', cls: '' },
  partial: { text: '部分解析', cls: 'tag-amber' },
  empty: { text: '待补充文字', cls: 'tag-amber' },
  image: { text: '图片存档', cls: 'tag-blue' },
  error: { text: '解析失败', cls: 'tag-danger' },
};

function decorateDoc(doc) {
  const st = STATUS_MAP[doc.status] || STATUS_MAP.ready;
  const parts = [format.formatSize(doc.size)];
  if (doc.chunkCount) parts.push(doc.chunkCount + ' 个片段');
  if (doc.pageCount) parts.push(doc.pageCount + ' 页');
  parts.push(format.formatDate(doc.createdAt));
  return {
    id: doc.id,
    name: doc.name,
    kind: doc.kind,
    badge: format.kindLabel(doc.kind),
    meta: parts.join(' · '),
    statusText: st.text,
    statusClass: st.cls,
    chunkCount: doc.chunkCount || 0,
    createdAt: doc.createdAt,
  };
}

export default { decorateDoc: decorateDoc, STATUS_MAP: STATUS_MAP };
