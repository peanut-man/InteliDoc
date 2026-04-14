import { useState } from "react";

import { uploadMultiplePdfs, uploadSinglePdf } from "../services/api.js";

function UploadPage() {
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [dragActive, setDragActive] = useState(false);
  const [promptVersion, setPromptVersion] = useState("");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const mergeFiles = (incomingFiles) => {
    const all = [...selectedFiles, ...incomingFiles];
    const deduped = [];
    const seen = new Set();

    all.forEach((file) => {
      const key = `${file.name}-${file.size}-${file.lastModified}`;
      if (!seen.has(key) && file.type === "application/pdf") {
        seen.add(key);
        deduped.push(file);
      }
    });

    setSelectedFiles(deduped);
  };

  const handleFiles = (event) => {
    mergeFiles(Array.from(event.target.files || []));
  };

  const handleDrop = (event) => {
    event.preventDefault();
    setDragActive(false);
    mergeFiles(Array.from(event.dataTransfer.files || []));
  };

  const removeFile = (targetName) => {
    setSelectedFiles((current) => current.filter((file) => file.name !== targetName));
  };

  const handleUpload = async () => {
    if (!selectedFiles.length) {
      setError("Please choose at least one PDF.");
      return;
    }

    setError("");
    setLoading(true);
    setResult(null);

    try {
      let response;
      if (selectedFiles.length === 1) {
        response = await uploadSinglePdf(selectedFiles[0], promptVersion || undefined);
      } else {
        response = await uploadMultiplePdfs(selectedFiles, promptVersion || undefined);
      }
      setResult(response);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Upload failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
      <article className="rounded-2xl border border-white/80 bg-white p-6 shadow-panel">
        <h2 className="font-display text-2xl text-ink">Upload Invoices</h2>
        <p className="mt-2 text-sm text-slate-600">Upload one or many PDFs. The backend will extract and validate invoice data automatically.</p>

        <div className="mt-5 space-y-4">
          <label className="block text-sm font-semibold text-slate-600">
            Prompt Version (optional)
            <input
              value={promptVersion}
              onChange={(event) => setPromptVersion(event.target.value)}
              placeholder="e.g. v1"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
            />
          </label>

          <label
            onDragOver={(event) => {
              event.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            className={`block rounded-xl border-2 border-dashed p-6 text-center transition ${
              dragActive ? "border-ink bg-slate-100" : "border-tide/35 bg-paper"
            }`}
          >
            <span className="block text-sm font-semibold text-slate-700">Drag and drop PDF files here</span>
            <span className="mt-1 block text-xs text-slate-500">or click to browse</span>
            <input type="file" accept="application/pdf,.pdf" multiple className="mt-3 w-full text-sm" onChange={handleFiles} />
            <span className="mt-2 block text-xs text-slate-500">Selected: {selectedFiles.length}</span>
          </label>

          <div className="max-h-44 overflow-auto rounded-xl border border-slate-200 bg-slate-50 p-3">
            {selectedFiles.length === 0 ? (
              <p className="text-xs text-slate-500">No files selected yet.</p>
            ) : (
              <ul className="space-y-2">
                {selectedFiles.map((file) => (
                  <li key={`${file.name}-${file.lastModified}`} className="flex items-center justify-between rounded-lg bg-white px-3 py-2 text-xs">
                    <div>
                      <p className="font-semibold text-slate-700">{file.name}</p>
                      <p className="text-slate-500">{(file.size / 1024).toFixed(1)} KB</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeFile(file.name)}
                      className="rounded-md bg-rose-100 px-2 py-1 font-semibold text-rose-700"
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <button
            type="button"
            onClick={handleUpload}
            disabled={loading}
            className="w-full rounded-xl bg-ink px-4 py-3 text-sm font-bold text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-70"
          >
            {loading ? "Uploading and extracting..." : "Upload PDFs"}
          </button>

          {error ? <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p> : null}
        </div>
      </article>

      <article className="rounded-2xl border border-white/80 bg-white p-6 shadow-panel">
        <h3 className="font-display text-xl text-ink">Latest Result</h3>
        {result ? (
          <pre className="mt-3 max-h-[420px] overflow-auto rounded-xl bg-slate-900 p-4 text-xs text-slate-100">{JSON.stringify(result, null, 2)}</pre>
        ) : (
          <p className="mt-3 text-sm text-slate-500">No upload performed yet.</p>
        )}
      </article>
    </section>
  );
}

export default UploadPage;