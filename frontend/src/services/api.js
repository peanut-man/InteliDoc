import axios from "axios";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api/v1"
});

export const fetchDocuments = async () => {
  const { data } = await api.get("/documents");
  return data;
};

export const fetchMetrics = async () => {
  const { data } = await api.get("/metrics");
  return data;
};

export const fetchDocumentById = async (id) => {
  const { data } = await api.get(`/documents/${id}`);
  return data;
};

export const uploadSinglePdf = async (file, promptVersion) => {
  const formData = new FormData();
  formData.append("file", file);
  if (promptVersion) {
    formData.append("prompt_version", promptVersion);
  }
  const { data } = await api.post("/documents", formData);
  return data;
};

export const uploadMultiplePdfs = async (files, promptVersion) => {
  const formData = new FormData();
  files.forEach((file) => formData.append("files", file));
  if (promptVersion) {
    formData.append("prompt_version", promptVersion);
  }
  const { data } = await api.post("/documents/multiple", formData);
  return data;
};

export const reprocessDocument = async (id, promptVersion) => {
  const payload = promptVersion ? { prompt_version: promptVersion } : {};
  const { data } = await api.post(`/reprocess/${id}`, payload);
  return data;
};

export const updateDocument = async (id, updatePayload) => {
  const { data } = await api.patch(`/documents/${id}`, updatePayload);
  return data;
};

export default api;