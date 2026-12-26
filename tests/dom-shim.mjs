// Lightweight DOM, Storage, and Browser globals shim for React 18 createRoot + act in Node.

class FakeNode {
  constructor(nodeType, nodeName) {
    this.nodeType = nodeType;
    this.nodeName = nodeName;
    this.childNodes = [];
    this.parentNode = null;
    this.ownerDocument = null;
    this._listeners = new Map();
  }

  get firstChild() {
    return this.childNodes[0] || null;
  }

  get lastChild() {
    return this.childNodes[this.childNodes.length - 1] || null;
  }

  get nextSibling() {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    return idx >= 0 ? this.parentNode.childNodes[idx + 1] || null : null;
  }

  get previousSibling() {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    return idx > 0 ? this.parentNode.childNodes[idx - 1] || null : null;
  }

  appendChild(child) {
    if (child.nodeType === 11) {
      for (const grand of [...child.childNodes]) {
        this.appendChild(grand);
      }
      return child;
    }
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    child.ownerDocument = this.ownerDocument;
    this.childNodes.push(child);
    return child;
  }

  insertBefore(newChild, refChild) {
    if (!refChild) return this.appendChild(newChild);
    if (newChild.nodeType === 11) {
      for (const grand of [...newChild.childNodes]) {
        this.insertBefore(grand, refChild);
      }
      return newChild;
    }
    if (newChild.parentNode) newChild.parentNode.removeChild(newChild);
    newChild.parentNode = this;
    newChild.ownerDocument = this.ownerDocument;
    const idx = this.childNodes.indexOf(refChild);
    if (idx === -1) {
      this.childNodes.push(newChild);
    } else {
      this.childNodes.splice(idx, 0, newChild);
    }
    return newChild;
  }

  removeChild(child) {
    const idx = this.childNodes.indexOf(child);
    if (idx >= 0) {
      this.childNodes.splice(idx, 1);
      child.parentNode = null;
    }
    return child;
  }

  addEventListener(type, fn) {
    if (!this._listeners.has(type)) this._listeners.set(type, new Set());
    this._listeners.get(type).add(fn);
  }

  removeEventListener(type, fn) {
    this._listeners.get(type)?.delete(fn);
  }

  dispatchEvent(event) {
    let stopped = false;
    const ev = {
      type: event?.type || 'click',
      bubbles: true,
      cancelable: true,
      target: this,
      currentTarget: this,
      defaultPrevented: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
      stopPropagation() {
        stopped = true;
      },
      stopImmediatePropagation() {
        stopped = true;
      },
      ...event,
    };
    let cur = this;
    while (cur && !stopped) {
      ev.currentTarget = cur;
      const set = cur._listeners?.get(ev.type);
      if (set) {
        for (const fn of [...set]) fn(ev);
      }
      if (typeof cur[`on${ev.type}`] === 'function') {
        cur[`on${ev.type}`](ev);
      }
      if (!ev.bubbles) break;
      cur = cur.parentNode || (cur === this.ownerDocument ? null : this.ownerDocument);
    }
    return !ev.defaultPrevented;
  }

  get textContent() {
    if (this.nodeType === 3) return this.nodeValue || '';
    return this.childNodes.map((c) => c.textContent).join('');
  }

  set textContent(val) {
    this.childNodes = [];
    if (val !== '' && val !== null && val !== undefined) {
      const text = new FakeText(String(val));
      text.ownerDocument = this.ownerDocument;
      this.appendChild(text);
    }
  }
}

class FakeText extends FakeNode {
  constructor(text) {
    super(3, '#text');
    this.nodeValue = String(text);
  }
  get data() {
    return this.nodeValue;
  }
  set data(v) {
    this.nodeValue = String(v);
  }
}

class FakeComment extends FakeNode {
  constructor(text) {
    super(8, '#comment');
    this.nodeValue = String(text);
  }
}

class FakeDocumentFragment extends FakeNode {
  constructor() {
    super(11, '#document-fragment');
  }
}

class FakeElement extends FakeNode {
  constructor(tagName) {
    const upper = String(tagName).toUpperCase();
    super(1, upper);
    this.tagName = upper;
    this.localName = String(tagName).toLowerCase();
    this.attributes = new Map();
    this.style = {};
    this.value = '';
    this.checked = false;
    this.selected = false;
    this.selectedIndex = 0;
    this.disabled = false;
    this.className = '';
  }

  get options() {
    return this.querySelectorAll((el) => el.tagName === 'OPTION');
  }

  setAttribute(name, val) {
    const s = String(val);
    this.attributes.set(name, s);
    if (name === 'class') this.className = s;
    if (name === 'value') this.value = s;
  }

  getAttribute(name) {
    return this.attributes.has(name) ? this.attributes.get(name) : null;
  }

  removeAttribute(name) {
    this.attributes.delete(name);
    if (name === 'class') this.className = '';
  }

  hasAttribute(name) {
    return this.attributes.has(name);
  }

  focus() {}
  blur() {}
  click() {
    this.dispatchEvent({ type: 'click' });
  }

  set innerHTML(val) {
    this.childNodes = [];
    if (val) {
      const t = new FakeText(String(val));
      t.ownerDocument = this.ownerDocument;
      this.appendChild(t);
    }
  }

  get innerHTML() {
    return this.childNodes
      .map((c) => {
        if (c.nodeType === 3) return c.nodeValue;
        if (c.nodeType === 8) return `<!--${c.nodeValue}-->`;
        if (c.nodeType === 1) {
          const attrs = [...c.attributes.entries()]
            .map(([k, v]) => ` ${k}="${String(v).replace(/"/g, '&quot;')}"`)
            .join('');
          return `<${c.localName}${attrs}>${c.innerHTML}</${c.localName}>`;
        }
        return '';
      })
      .join('');
  }

  querySelectorAll(predicate) {
    const results = [];
    const walk = (node) => {
      for (const child of node.childNodes) {
        if (child.nodeType === 1) {
          if (predicate(child)) results.push(child);
          walk(child);
        }
      }
    };
    walk(this);
    return results;
  }
}

export class MemoryStorage {
  constructor() {
    this._map = new Map();
  }
  get length() {
    return this._map.size;
  }
  key(index) {
    return [...this._map.keys()][index] ?? null;
  }
  getItem(k) {
    const key = String(k);
    return this._map.has(key) ? this._map.get(key) : null;
  }
  setItem(k, v) {
    this._map.set(String(k), String(v));
  }
  removeItem(k) {
    this._map.delete(String(k));
  }
  clear() {
    this._map.clear();
  }
}

export function installDomGlobals() {
  const docListeners = new Map();
  const winListeners = new Map();

  const fakeDocument = {
    nodeType: 9,
    nodeName: '#document',
    visibilityState: 'visible',
    title: '',
    body: null,
    head: null,
    documentElement: null,
    activeElement: null,
    createElement(tag) {
      const el = new FakeElement(tag);
      el.ownerDocument = fakeDocument;
      return el;
    },
    createElementNS(_ns, tag) {
      const el = new FakeElement(tag);
      el.ownerDocument = fakeDocument;
      return el;
    },
    createTextNode(text) {
      const t = new FakeText(text);
      t.ownerDocument = fakeDocument;
      return t;
    },
    createComment(text) {
      const c = new FakeComment(text);
      c.ownerDocument = fakeDocument;
      return c;
    },
    createDocumentFragment() {
      const f = new FakeDocumentFragment();
      f.ownerDocument = fakeDocument;
      return f;
    },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      docListeners.get(type)?.delete(fn);
    },
    dispatchEvent(ev) {
      for (const fn of [...(docListeners.get(ev.type) || [])]) fn(ev);
    },
  };

  fakeDocument.documentElement = fakeDocument.createElement('html');
  fakeDocument.head = fakeDocument.createElement('head');
  fakeDocument.body = fakeDocument.createElement('body');
  fakeDocument.documentElement.appendChild(fakeDocument.head);
  fakeDocument.documentElement.appendChild(fakeDocument.body);

  const localStorage = new MemoryStorage();
  const sessionStorage = new MemoryStorage();

  const fakeWindow = {
    document: fakeDocument,
    localStorage,
    sessionStorage,
    location: { href: 'http://localhost:5173/', pathname: '/', search: '' },
    navigator: { userAgent: 'node-test' },
    HTMLIFrameElement: FakeElement,
    HTMLInputElement: FakeElement,
    HTMLTextAreaElement: FakeElement,
    HTMLSelectElement: FakeElement,
    HTMLButtonElement: FakeElement,
    HTMLElement: FakeElement,
    Element: FakeElement,
    Node: FakeNode,
    SVGElement: FakeElement,
    confirm: () => true,
    alert: () => {},
    print: () => {},
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      winListeners.get(type)?.delete(fn);
    },
    dispatchEvent(ev) {
      for (const fn of [...(winListeners.get(ev.type) || [])]) fn(ev);
    },
  };
  fakeDocument.defaultView = fakeWindow;

  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.window = fakeWindow;
  globalThis.document = fakeDocument;
  globalThis.localStorage = localStorage;
  globalThis.sessionStorage = sessionStorage;
  globalThis.Node = FakeNode;
  globalThis.Element = FakeElement;
  globalThis.HTMLElement = FakeElement;
  globalThis.Text = FakeText;
  globalThis.Comment = FakeComment;
  globalThis.DocumentFragment = FakeDocumentFragment;
  if (!globalThis.navigator) globalThis.navigator = fakeWindow.navigator;

  return {
    window: fakeWindow,
    document: fakeDocument,
    localStorage,
    sessionStorage,
    reset() {
      localStorage.clear();
      sessionStorage.clear();
      docListeners.clear();
      winListeners.clear();
      fakeDocument.title = '';
      fakeDocument.visibilityState = 'visible';
      fakeWindow.location.href = 'http://localhost:5173/';
      fakeWindow.confirm = () => true;
    },
  };
}
