(function () {
    "use strict";

    const dropzone = document.getElementById("dropzone");
    const fileInput = document.getElementById("fileInput");
    const exposureInput = document.getElementById("exposure");
    const contrastInput = document.getElementById("contrast");
    const saturationInput = document.getElementById("saturation");
    const intensityInput = document.getElementById("intensity");
    const hueInput = document.getElementById("hue");
    const pipelineSelect = document.getElementById("pipeline");
    const piedrasOpts = document.getElementById("piedrasOpts");
    const customSection = document.getElementById("customSection");
    const processBtn = document.getElementById("processBtn");
    const loading = document.getElementById("loading");
    const previewSection = document.getElementById("previewSection");
    const previewGrid = document.getElementById("previewGrid");
    const downloadZipBtn = document.getElementById("downloadZipBtn");

    let uploadedFiles = [];
    let processedFiles = [];

    const ACCEPT = ".jpg,.jpeg,.png,.tiff,.tif";

    function showLoading(show) {
        loading.classList.toggle("hidden", !show);
    }

    function updateProcessButton() {
        processBtn.disabled = uploadedFiles.length === 0;
    }

    function clamp(n, lo, hi) {
        return Math.min(hi, Math.max(lo, n));
    }

    /** Normaliza el valor del campo al rango y escribe de vuelta (entero si intFlag). */
    function normalizeBasicField(el, def, lo, hi, intFlag) {
        if (!el) return def;
        var v = parseFloat(el.value, 10);
        if (!isFinite(v)) {
            v = def;
        } else {
            v = clamp(v, lo, hi);
            if (intFlag) {
                v = Math.round(v);
            }
        }
        el.value = String(v);
        return v;
    }

    function wireBasicFieldBlur(el, def, lo, hi, intFlag) {
        if (!el) return;
        el.addEventListener("blur", function () {
            normalizeBasicField(el, def, lo, hi, intFlag);
        });
    }

    wireBasicFieldBlur(exposureInput, 100, 50, 100, true);
    wireBasicFieldBlur(contrastInput, 0, -100, 100, true);
    wireBasicFieldBlur(saturationInput, 100, 0, 200, true);
    wireBasicFieldBlur(intensityInput, 100, 0, 200, true);
    wireBasicFieldBlur(hueInput, 0, -180, 180, true);

    pipelineSelect.addEventListener("change", function () {
        const v = this.value;
        piedrasOpts.classList.toggle("hidden", v !== "piedras");
        customSection.classList.toggle("hidden", v !== "custom");
    });

    const brightnessDeltaEl = document.getElementById("brightnessDelta");
    const brightnessValEl = document.getElementById("brightnessVal");
    if (brightnessDeltaEl && brightnessValEl) {
        brightnessDeltaEl.addEventListener("input", function () {
            brightnessValEl.textContent = this.value;
        });
    }

    dropzone.addEventListener("click", function (e) {
        if (e.target === fileInput) return;
        fileInput.click();
    });

    dropzone.addEventListener("dragover", function (e) {
        e.preventDefault();
        dropzone.classList.add("dragover");
    });

    dropzone.addEventListener("dragleave", function () {
        dropzone.classList.remove("dragover");
    });

    dropzone.addEventListener("drop", function (e) {
        e.preventDefault();
        dropzone.classList.remove("dragover");
        const files = Array.from(e.dataTransfer.files).filter(function (f) {
            const ext = "." + (f.name.split(".").pop() || "").toLowerCase();
            return [".jpg", ".jpeg", ".png", ".tiff", ".tif"].indexOf(ext) !== -1;
        });
        if (files.length) uploadFiles(files);
    });

    fileInput.addEventListener("change", function () {
        const files = Array.from(this.files || []);
        if (files.length) uploadFiles(files);
        this.value = "";
    });

    function uploadFiles(files) {
        const formData = new FormData();
        files.forEach(function (f) {
            formData.append("files[]", f);
        });

        showLoading(true);
        fetch("/upload", {
            method: "POST",
            body: formData,
        })
            .then(function (r) {
                if (!r.ok) throw new Error("Error en subida");
                return r.json();
            })
            .then(function (data) {
                uploadedFiles = uploadedFiles.concat(data.files || []);
                updateProcessButton();
                previewSection.classList.add("hidden");
                previewGrid.innerHTML = "";
                processedFiles = [];
            })
            .catch(function () {
                alert("Error al subir las imágenes. Revisa el formato (JPG, PNG, TIFF).");
            })
            .finally(function () {
                showLoading(false);
            });
    }

    function getPipelineSteps() {
        const pipeline = (pipelineSelect && pipelineSelect.value) ? pipelineSelect.value : "none";
        const steps = {};

        if (pipeline === "piedras") {
            steps.lab_l_after_piedras = document.getElementById("piedrasLabL") ? document.getElementById("piedrasLabL").checked : true;
            steps.otsu_after_lab = document.getElementById("piedrasOtsu") ? document.getElementById("piedrasOtsu").checked : false;
            return { pipeline: pipeline, steps: steps };
        }

        if (pipeline !== "custom") {
            return { pipeline: pipeline, steps: {} };
        }

        function num(id, def) {
            const el = document.getElementById(id);
            return el ? parseFloat(el.value, 10) : def;
        }
        function checked(id) {
            const el = document.getElementById(id);
            return el ? el.checked : false;
        }

        steps.normalize_01 = checked("cbNormalize");
        steps.bilateral = { enabled: checked("cbBilateral"), d: num("bilateralD", 9), sigma_color: num("bilateralSigmaColor", 75), sigma_space: num("bilateralSigmaSpace", 75) };
        steps.clahe = { enabled: checked("cbClahe"), clip_limit: num("claheClip", 20) / 10, tile_size: num("claheTile", 8) };
        steps.gamma = { enabled: checked("cbGamma"), value: num("gammaValue", 100) / 100 };
        steps.brightness_delta = checked("cbBrightness") ? num("brightnessDelta", 0) : 0;
        steps.lab_l = checked("cbLabL");
        steps.exg = checked("cbExg");
        steps.exg_otsu = checked("cbExgOtsu");
        const hsvSel = document.getElementById("hsvChannel");
        steps.hsv_channel = (checked("cbHsv") && hsvSel) ? hsvSel.value : null;
        steps.otsu = checked("cbOtsu");
        steps.butterworth = { enabled: checked("cbButterworth"), cutoff: num("butterworthCutoff", 30), order: num("butterworthOrder", 2) };
        steps.boxcox = { enabled: checked("cbBoxcox"), lam: num("boxcoxLam", 5) / 10 };
        const morphOpEl = document.getElementById("morphOp");
        steps.morphological = { enabled: checked("cbMorph"), op: morphOpEl ? morphOpEl.value : "open", kernel_size: num("morphKernel", 5) };

        return { pipeline: "custom", steps: steps };
    }

    processBtn.addEventListener("click", function () {
        if (uploadedFiles.length === 0) return;

        const expPct = normalizeBasicField(exposureInput, 100, 50, 100, true);
        const exposure = expPct / 100;
        const contrast = normalizeBasicField(contrastInput, 0, -100, 100, true);
        const saturation = normalizeBasicField(saturationInput, 100, 0, 200, true);
        const intensity = normalizeBasicField(intensityInput, 100, 0, 200, true);
        const hue = normalizeBasicField(hueInput, 0, -180, 180, true);
        const pl = getPipelineSteps();
        const ids = uploadedFiles.map(function (f) {
            return { id: f.id, name: f.name };
        });

        showLoading(true);
        fetch("/process", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                exposure: exposure,
                contrast: contrast,
                saturation: saturation,
                intensity: intensity,
                hue: hue,
                pipeline: pl.pipeline,
                steps: pl.steps,
                ids: ids,
            }),
        })
            .then(function (r) {
                if (!r.ok) throw new Error("Error al procesar");
                return r.json();
            })
            .then(function (data) {
                processedFiles = (data.processed || []).filter(function (p) {
                    return !p.error;
                });
                renderPreviews();
                previewSection.classList.remove("hidden");
            })
            .catch(function () {
                alert("Error al procesar las imágenes.");
            })
            .finally(function () {
                showLoading(false);
            });
    });

    function renderPreviews() {
        previewGrid.innerHTML = "";
        var cacheBust = "?v=" + Date.now();
        processedFiles.forEach(function (p) {
            const orig = uploadedFiles.find(function (u) {
                return u.id === p.id;
            });
            const card = document.createElement("div");
            card.className = "preview-card";
            var origUrl = orig ? orig.url : "";
            var procUrl = (p.url || "") + cacheBust;
            var fn = p.filename || p.id;
            card.innerHTML =
                "<h3 title=\"" + escapeHtml(p.name) + "\">" + escapeHtml(p.name) + "</h3>" +
                "<div class=\"preview-images\">" +
                "<figure><img src=\"" + origUrl + "\" alt=\"Original\"><figcaption>Original</figcaption></figure>" +
                "<figure><img src=\"" + procUrl + "\" alt=\"Procesada\"><figcaption>Procesada</figcaption></figure>" +
                "</div>" +
                "<div class=\"actions\">" +
                "<button type=\"button\" class=\"btn btn-download\" data-filename=\"" + escapeHtml(fn) + "\">Descargar</button>" +
                "</div>";
            previewGrid.appendChild(card);
        });

        previewGrid.querySelectorAll(".btn-download").forEach(function (btn) {
            btn.addEventListener("click", function () {
                const filename = this.getAttribute("data-filename");
                if (filename) window.location.href = "/download/" + encodeURIComponent(filename);
            });
        });
    }

    downloadZipBtn.addEventListener("click", function () {
        if (processedFiles.length === 0) return;

        const names = {};
        processedFiles.forEach(function (p) {
            names[p.id] = p.name || p.filename;
        });

        fetch("/download_zip", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ids: processedFiles.map(function (p) { return p.id; }), names: names }),
        })
            .then(function (r) {
                if (!r.ok) throw new Error("Error ZIP");
                return r.blob();
            })
            .then(function (blob) {
                const a = document.createElement("a");
                a.href = URL.createObjectURL(blob);
                a.download = "processed_images.zip";
                a.click();
                URL.revokeObjectURL(a.href);
            })
            .catch(function () {
                alert("Error al generar el ZIP.");
            });
    });

    function escapeHtml(s) {
        if (!s) return "";
        const div = document.createElement("div");
        div.textContent = s;
        return div.innerHTML;
    }
})();
