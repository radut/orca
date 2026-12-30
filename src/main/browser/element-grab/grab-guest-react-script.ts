// Escape the arrow in the guest source to keep the entire script one-byte in V8 and IPC.
const PATH_SEPARATOR = ' \\u2192 '

export const GRAB_GUEST_REACT_SCRIPT = `  function isElementFixed(el) {
    var current = el;
    while (current && current !== document.body) {
      var position = window.getComputedStyle(current).position;
      if (position === 'fixed' || position === 'sticky') return true;
      // Cross into the host so a fixed web component still counts for elements inside it.
      current = composedParent(current);
    }
    return false;
  }

  function getFiberFromElement(el) {
    var keys = Object.keys(el);
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].indexOf('__reactFiber$') === 0 || keys[i].indexOf('__reactInternalInstance$') === 0) {
        try {
          return el[keys[i]] || null;
        } catch (e) {
          return null;
        }
      }
    }
    return null;
  }

  function getComponentNameFromFiber(fiber) {
    if (!fiber) return null;
    var type = fiber.type || fiber.elementType;
    if (!type || typeof type === 'string') return null;
    if (type.displayName || type.name) return type.displayName || type.name;
    if (type.render && (type.render.displayName || type.render.name)) {
      return type.render.displayName || type.render.name;
    }
    if (type.type && (type.type.displayName || type.type.name)) {
      return type.type.displayName || type.type.name;
    }
    return null;
  }

  function shouldSkipReactName(name) {
    if (!name || name.length <= 2) return true;
    return /^(Fragment|Root|Routes|Route|Outlet|Provider|Consumer|Profiler|Suspense)$/.test(name) ||
      /(?:Boundary|BoundaryHandler|Router|Provider|Consumer|Context|Wrapper)$/.test(name) ||
      /^(Inner|Outer|Client|Server|RSC|Dev|React|Hot)/.test(name);
  }

  function cleanSourcePath(path) {
    if (!path) return '';
    return String(path)
      .replace(/[?#].*$/, '')
      .replace(/^turbopack:\\/\\/\\/\\[project\\]\\//, '')
      .replace(/^webpack-internal:\\/\\/\\/\\.\\//, '')
      .replace(/^webpack-internal:\\/\\/\\//, '')
      .replace(/^webpack:\\/\\/\\/\\.\\//, '')
      .replace(/^webpack:\\/\\/\\//, '')
      .replace(/^turbopack:\\/\\/\\//, '')
      .replace(/^https?:\\/\\/[^/]+\\//, '')
      .replace(/^file:\\/\\/\\//, '/')
      .replace(/^\\([^)]+\\)\\/\\.\\//, '')
      .replace(/^\\.\\//, '');
  }

  // React 19 dropped _debugSource; use the first app frame of the element's creation stack.
  // Its column is in the served (transformed) code, so only the line is kept.
  function getDebugStackSource(debugStack) {
    var stack = debugStack && typeof debugStack === 'object' ? debugStack.stack : debugStack;
    if (typeof stack !== 'string') return null;
    var lines = stack.split('\\n');
    for (var i = 1; i < lines.length && i < 20; i++) {
      var match = /^\\s*at (?:.*? \\()?(.+?):(\\d+):(\\d+)\\)?$/.exec(lines[i]);
      if (!match || /\\/node_modules\\/|\\/_next\\/static\\/|^node:|<anonymous>/.test(match[1])) continue;
      return { fileName: match[1], lineNumber: match[2] };
    }
    return null;
  }

  // Vue dev builds stamp each component with __file (Vue 3 instance.type, Vue 2 $options); no line is kept.
  function getVueSourceFile(el) {
    for (var node = el, depth = 0; node && depth < 35; node = node.parentElement, depth++) {
      var instance = node.__vueParentComponent || node.__vue__;
      if (!instance) continue;
      for (var hops = 0; instance && hops < 35; hops++) {
        var file = (instance.type && instance.type.__file) || (instance.$options && instance.$options.__file);
        if (typeof file === 'string' && file) return cleanSourcePath(file);
        instance = instance.parent || instance.$parent;
      }
      return null;
    }
    return null;
  }

  function getReactMetadata(el) {
    try {
      var fiber = getFiberFromElement(el);
      var components = [];
      var sourceFile = null;
      var depth = 0;
      while (fiber && depth < 35) {
        var name = getComponentNameFromFiber(fiber);
        if (name && !shouldSkipReactName(name) && components.indexOf(name) === -1 && components.length < 6) {
          components.push(name);
        }
        if (!sourceFile) {
          var source = fiber._debugSource || (fiber._debugOwner && fiber._debugOwner._debugSource) ||
            getDebugStackSource(fiber._debugStack);
          if (source && source.fileName && source.lineNumber) {
            sourceFile = cleanSourcePath(source.fileName) + ':' + source.lineNumber +
              (source.columnNumber !== undefined ? ':' + source.columnNumber : '');
          }
        }
        fiber = fiber.return;
        depth++;
      }
      if (!sourceFile) sourceFile = getVueSourceFile(el);
      if (sourceFile && containsSecret(sourceFile)) sourceFile = null;
      return {
        reactComponents: components.length > 0
          ? clampStr(components.slice().reverse().map(function(c) { return '<' + c + '>'; }).join(' '), BUDGET.reactComponentsMaxLength)
          : null,
        sourceFile: sourceFile ? clampStr(sourceFile, BUDGET.sourceFileMaxLength) : null
      };
    } catch (e) {
      return { reactComponents: null, sourceFile: null };
    }
  }

  function buildScopedFrameSelector(frame) {
    var parts = [];
    for (var current = frame; current; ) {
      parts.unshift(buildSelector(current));
      var root = current.getRootNode ? current.getRootNode() : null;
      current = root && root.nodeType === 11 && root.host ? root.host : null;
    }
    return parts.join('${PATH_SEPARATOR}');
  }

  function extractPayload(el) {
    var rect = pickerFrameDom.rect(el, document, 'edge');
    if (!rect) throw new Error('Element is outside the picker viewport');
    var doc = pickerFrameDom.ownerDocument(el) || document;
    var frames = pickerFrameDom.framesTo(doc, document) || [];
    var outerFrame = frames[frames.length - 1];
    var framePath = frames.slice().reverse().map(buildScopedFrameSelector);
    var readablePath = buildReadablePath(el);
    var rawFullPath = buildFullPath(el);
    var elementPath = (readablePath ? framePath.concat(readablePath) : framePath).join('${PATH_SEPARATOR}');
    var fullPath = (rawFullPath ? framePath.concat(rawFullPath) : framePath).join('${PATH_SEPARATOR}');
    var react = getReactMetadata(el);
    return {
      page: {
        sanitizedUrl: sanitizeUrl(window.location.href),
        title: document.title || '',
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        scrollX: window.scrollX,
        scrollY: window.scrollY,
        devicePixelRatio: window.devicePixelRatio || 1,
        capturedAt: new Date().toISOString()
      },
      target: {
        tagName: el.tagName.toLowerCase(),
        selector: buildSelector(el),
        elementPath: clampStr(elementPath, BUDGET.pathMaxLength),
        fullPath: clampStr(fullPath, BUDGET.pathMaxLength),
        cssClasses: containsSecret(el.getAttribute('class') || '')
          ? '[redacted]'
          : clampStr(el.getAttribute('class') || '', BUDGET.cssClassesMaxLength),
        nearbyElements: getNearbyElements(el),
        selectedText: getSelectedText(doc) || null,
        isFixed: isElementFixed(outerFrame || el),
        reactComponents: react.reactComponents,
        sourceFile: react.sourceFile,
        textSnippet: getTextSnippet(el),
        htmlSnippet: getHtmlSnippet(el),
        attributes: getSafeAttributes(el),
        accessibility: getAccessibility(el),
        rectViewport: {
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height
        },
        rectPage: {
          x: rect.x + window.scrollX,
          y: rect.y + window.scrollY,
          width: rect.width,
          height: rect.height
        },
        computedStyles: getComputedStyleSubset(el)
      },
      nearbyText: getNearbyText(el),
      ancestorPath: getAncestorPath(el),
      screenshot: null
    };
  }

  // Catch selection clicks in the overlay so the page does not receive them.
`
