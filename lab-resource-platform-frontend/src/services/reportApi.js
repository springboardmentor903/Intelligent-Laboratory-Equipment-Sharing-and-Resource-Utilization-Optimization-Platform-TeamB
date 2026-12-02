import api from "./api";

export const previewReport = (filterRequest) =>
  api.post("/api/reports/preview", filterRequest);

export const exportReportPdf = (filterRequest) =>
  api.post("/api/reports/export/pdf", filterRequest, {
    responseType: "blob",
  });

export const exportReportExcel = (filterRequest) =>
  api.post("/api/reports/export/excel", filterRequest, {
    responseType: "blob",
  });
