(() => {
  const $ = (id) => document.getElementById(id);

  const inputText = $("inputText");
  const outputText = $("outputText");
  const encodeBtn = $("encodeBtn");
  const decodeBtn = $("decodeBtn");
  const clearBtn = $("clearBtn");
  const copyOutputBtn = $("copyOutputBtn");
  const swapBtn = $("swapBtn");
  const wrapCheckbox = $("wrapCheckbox");
  const statusBadge = $("statusBadge");
  const themeToggle = $("themeToggle");

  function isProbablyK8sSecretYaml(text) {
    return /kind:\s*Secret\b/.test(text) && /data:\s*$/m.test(text);
  }

  function decodeK8sSecretYaml(text) {
    const lines = text.split(/\r?\n/);
    let inDataBlock = false;
    let dataIndent = null;

    const decodedLines = lines.map((line) => {
      const dataMatch = /^(\s*)data:\s*$/.exec(line);
      if (dataMatch) {
        inDataBlock = true;
        dataIndent = dataMatch[1] ?? "";
        return line;
      }

      if (!inDataBlock) {
        return line;
      }

      // Leave when we go out of the data: indentation level
      if (dataIndent !== null && line.trim() !== "" && !line.startsWith(dataIndent + " ")) {
        inDataBlock = false;
        return line;
      }

      // Try to decode only simple key: value lines
      const kv = /^(\s*)([A-Za-z0-9_\-]+)\s*:\s*(\S.*)$/.exec(line);
      if (!kv) {
        return line;
      }

      const [, indent, key, rawValue] = kv;
      const value = rawValue.trim();

      // Support empty values
      if (value === "" || value === '""' || value === "''") {
        return line;
      }

      try {
        const decoded = fromBase64(value);
        // If decode succeeded, replace value with decoded string
        return `${indent}${key}: ${decoded}`;
      } catch {
        // Not valid Base64 — keep as-is
        return line;
      }
    });

    return decodedLines.join("\n");
  }

  function setStatus(kind, message) {
    statusBadge.textContent = message;
    statusBadge.classList.remove("status-idle", "status-success", "status-error");
    if (kind === "success") statusBadge.classList.add("status-success");
    else if (kind === "error") statusBadge.classList.add("status-error");
    else statusBadge.classList.add("status-idle");
  }

  function toBase64(str) {
    try {
      const encoder = new TextEncoder();
      const bytes = encoder.encode(str);
      let binary = "";
      for (let i = 0; i < bytes.length; i += 1) {
        binary += String.fromCharCode(bytes[i]);
      }
      return btoa(binary);
    } catch (err) {
      throw new Error("Encoding failed: " + err.message);
    }
  }

  function fromBase64(b64) {
    try {
      const binary = atob(b64.trim());
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      const decoder = new TextDecoder("utf-8", { fatal: false });
      return decoder.decode(bytes);
    } catch (err) {
      throw new Error("Decoding failed: invalid Base64 or charset.");
    }
  }

  function encode() {
    const input = inputText.value;
    if (!input) {
      outputText.value = "";
      setStatus("idle", "Idle · No input");
      return;
    }

    try {
      const result = toBase64(input);
      outputText.value = result;
      setStatus("success", "Encoded successfully");
    } catch (err) {
      console.error(err);
      setStatus("error", err.message || "Something went wrong");
      outputText.value = "";
    }
  }

  function decode() {
    const input = inputText.value;
    if (!input) {
      outputText.value = "";
      setStatus("idle", "Idle · No input");
      return;
    }

    try {
      let result;
      if (isProbablyK8sSecretYaml(input)) {
        result = decodeK8sSecretYaml(input);
        setStatus("success", "Decoded YAML data values");
      } else {
        result = fromBase64(input);
        setStatus("success", "Decoded successfully");
      }
      outputText.value = result;
    } catch (err) {
      console.error(err);
      setStatus("error", err.message || "Something went wrong");
      outputText.value = "";
    }
  }

  function clearAll() {
    inputText.value = "";
    outputText.value = "";
    setStatus("idle", "Idle");
  }

  async function copyOutput() {
    if (!outputText.value) {
      setStatus("idle", "Nothing to copy");
      return;
    }
    try {
      await navigator.clipboard.writeText(outputText.value);
      setStatus("success", "Output copied to clipboard");
    } catch {
      setStatus("error", "Clipboard unavailable in this browser");
    }
  }

  function swapIO() {
    const currentInput = inputText.value;
    inputText.value = outputText.value;
    outputText.value = currentInput;
    setStatus("idle", "Swapped input/output");
  }

  function applyWrap() {
    if (wrapCheckbox.checked) {
      outputText.classList.add("wrap-soft");
    } else {
      outputText.classList.remove("wrap-soft");
    }
  }

  function initTheme() {
    const stored = window.localStorage.getItem("b64web-theme");
    // Default to dark theme
    const theme = stored || "dark";
    document.documentElement.dataset.theme = theme;
    themeToggle.textContent = theme === "dark" ? "Light mode" : "Dark mode";
  }

  function toggleTheme() {
    const current = document.documentElement.dataset.theme || "dark";
    const next = current === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    window.localStorage.setItem("b64web-theme", next);
    themeToggle.textContent = next === "dark" ? "Light mode" : "Dark mode";
  }

  encodeBtn.addEventListener("click", encode);
  decodeBtn.addEventListener("click", decode);
  clearBtn.addEventListener("click", clearAll);
  copyOutputBtn.addEventListener("click", copyOutput);
  swapBtn.addEventListener("click", swapIO);
  wrapCheckbox.addEventListener("change", applyWrap);
  themeToggle.addEventListener("click", toggleTheme);

  inputText.addEventListener("keydown", (ev) => {
    if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === "e") {
      ev.preventDefault();
      encode();
    } else if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === "d") {
      ev.preventDefault();
      decode();
    }
  });

  // Load content from URL parameters
  function loadFromURL() {
    const urlParams = new URLSearchParams(window.location.search);
    
    // Try 'input' parameter first (direct text, URL encoded)
    const inputParam = urlParams.get("input");
    if (inputParam) {
      try {
        inputText.value = decodeURIComponent(inputParam);
        setStatus("success", "Loaded from URL");
        return;
      } catch (e) {
        console.warn("Failed to decode input parameter:", e);
      }
    }
    
    // Try 'data' parameter (base64 encoded, for larger content)
    const dataParam = urlParams.get("data");
    if (dataParam) {
      try {
        const decoded = atob(dataParam.replace(/-/g, "+").replace(/_/g, "/"));
        inputText.value = decoded;
        setStatus("success", "Loaded from URL");
        return;
      } catch (e) {
        console.warn("Failed to decode data parameter:", e);
      }
    }
  }

  applyWrap();
  initTheme();
  loadFromURL();
  setStatus("idle", "Idle");
})();
