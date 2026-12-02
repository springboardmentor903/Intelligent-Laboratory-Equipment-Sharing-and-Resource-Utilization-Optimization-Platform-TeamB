import { useCallback, useEffect, useMemo, useState } from "react";
import "./ReportsPage.css";
import { useSearchParams } from "react-router-dom";
import {
    Bar,
    BarChart,
    CartesianGrid,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from "recharts";
import {
    FiDownload,
    FiFileText,
    FiRefreshCw,
    FiSearch,
} from "react-icons/fi";
import api from "../../services/api";

const REPORTS = [
    {
        value: "EQUIPMENT_UTILIZATION",
        label: "Equipment Utilization",
        description: "Review equipment usage and utilization rates.",
    },
    {
        value: "DEPARTMENT_USAGE",
        label: "Department Usage",
        description: "Compare resource usage across departments.",
    },
    {
        value: "MAINTENANCE_DOWNTIME",
        label: "Maintenance Downtime",
        description: "Review equipment maintenance and downtime.",
    },
    {
        value: "EQUIPMENT_SHARING",
        label: "Equipment Sharing",
        description: "Analyze equipment sharing activity.",
    },
    {
        value: "PROCUREMENT_COST_ANALYSIS",
        label: "Procurement Cost Analysis",
        description: "Review equipment procurement costs.",
    },
];

const getInitialFilters = (params) => ({
    reportType: params.get("reportType") || "EQUIPMENT_UTILIZATION",
    startDate: params.get("startDate") || "",
    endDate: params.get("endDate") || "",
    departmentId: params.get("departmentId") || "",
    categoryId: params.get("categoryId") || "",
    equipmentId: params.get("equipmentId") || "",
});

const formatValue = (value) => {
    if (value === null || value === undefined || value === "") return "—";
    if (typeof value === "number") return value.toLocaleString("en-IN");
    return String(value);
};

const getErrorMessage = async (error) => {
    const data = error?.response?.data;

    if (data instanceof Blob) {
        try {
            const text = await data.text();
            const parsed = JSON.parse(text);
            return parsed.message || parsed.error || text;
        } catch {
            return "The report request could not be completed.";
        }
    }

    return (
        data?.message ||
        data?.error ||
        error?.message ||
        "The report request could not be completed."
    );
};

const getFilename = (response, extension) => {
    const disposition = response.headers?.["content-disposition"];
    const match = disposition?.match(/filename="?([^";]+)"?/i);

    return match?.[1] || `Report_${Date.now()}.${extension}`;
};

export default function ReportsPage() {
    const [searchParams, setSearchParams] = useSearchParams();

    const [filters, setFilters] = useState(() =>
        getInitialFilters(searchParams)
    );
    const [report, setReport] = useState(null);
    const [loading, setLoading] = useState(false);
    const [exporting, setExporting] = useState("");
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const selectedReport = useMemo(
        () => REPORTS.find((item) => item.value === filters.reportType),
        [filters.reportType]
    );

    useEffect(() => {
        const nextFilters = getInitialFilters(searchParams);
        setFilters(nextFilters);
    }, [searchParams]);

    const updateFilter = (name, value) => {
        setFilters((previous) => ({
            ...previous,
            [name]: value,
        }));
        setSuccess("");
    };

    const buildRequest = useCallback(() => {
        const request = {
            reportType: filters.reportType,
            startDate: filters.startDate
                ? new Date(`${filters.startDate}T00:00:00`).toISOString()
                : null,
            endDate: filters.endDate
                ? new Date(`${filters.endDate}T23:59:59.999`).toISOString()
                : null,
            departmentId: filters.departmentId
                ? Number(filters.departmentId)
                : null,
            categoryId: filters.categoryId
                ? Number(filters.categoryId)
                : null,
            equipmentId: filters.equipmentId
                ? Number(filters.equipmentId)
                : null,
        };

        return request;
    }, [filters]);

    const updateUrl = () => {
        const params = {};

        Object.entries(filters).forEach(([key, value]) => {
            if (value !== "" && value !== null && value !== undefined) {
                params[key] = value;
            }
        });

        setSearchParams(params);
    };

    const handlePreview = async (event) => {
        event.preventDefault();

        if (
            filters.startDate &&
            filters.endDate &&
            filters.startDate > filters.endDate
        ) {
            setError("Start date cannot be later than end date.");
            return;
        }

        setLoading(true);
        setError("");
        setSuccess("");
        setReport(null);

        updateUrl();

        try {
            const response = await api.post(
                "/api/reports/preview",
                buildRequest()
            );

            setReport(response.data);
        } catch (err) {
            setError(await getErrorMessage(err));
        } finally {
            setLoading(false);
        }
    };

    const handleExport = async (format) => {
        setExporting(format);
        setError("");
        setSuccess("");

        try {
            const response = await api.post(
                `/api/reports/export/${format.toLowerCase()}`,
                {
                    ...buildRequest(),
                    format,
                },
                {
                    responseType: "blob",
                }
            );

            const extension = format === "PDF" ? "pdf" : "xlsx";
            const filename = getFilename(response, extension);
            const blob = new Blob([response.data], {
                type: response.headers?.["content-type"],
            });

            const downloadUrl = window.URL.createObjectURL(blob);
            const link = document.createElement("a");

            link.href = downloadUrl;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            link.remove();

            window.URL.revokeObjectURL(downloadUrl);

            setSuccess(`${format} report downloaded successfully.`);
        } catch (err) {
            setError(await getErrorMessage(err));
        } finally {
            setExporting("");
        }
    };

    const chartData = useMemo(() => {
        if (!report?.rows?.length) return [];

        return report.rows.slice(0, 12).map((row, index) => {
            const entries = Object.entries(row || {});
            const labelEntry = entries.find(
                ([key]) =>
                    /name|equipment|department|category|title/i.test(key)
            );

            const numericEntry = entries.find(
                ([key, value]) =>
                    typeof value === "number" &&
                    !/id/i.test(key)
            );

            return {
                name: labelEntry
                    ? formatValue(labelEntry[1])
                    : `Item ${index + 1}`,
                value: numericEntry ? numericEntry[1] : 0,
            };
        });
    }, [report]);

    const tableHeaders = report?.tableHeaders || [];
    const rows = report?.rows || [];

    return (
        <div className="reports-page p-4 md:p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-bold text-gray-800">
                        Reports
                    </h1>
                    <p className="text-sm text-gray-500 mt-1">
                        Generate, preview and export laboratory resource reports.
                    </p>
                </div>
                <FiFileText className="text-3xl text-blue-600" />
            </div>

            <section>
                <h2 className="text-lg font-semibold text-gray-800 mb-3">
                    Available Reports
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                    {REPORTS.map((item) => (
                        <button
                            type="button"
                            key={item.value}
                            onClick={() =>
                                updateFilter("reportType", item.value)
                            }
                            className={`text-left rounded-xl border p-4 transition ${
                                filters.reportType === item.value
                                    ? "border-blue-600 bg-blue-50 ring-1 ring-blue-600"
                                    : "border-gray-200 bg-white hover:border-blue-300"
                            }`}
                        >
                            <div className="flex items-center gap-2 mb-2">
                                <FiFileText className="text-blue-600" />
                                <span className="font-semibold text-gray-800">
                                    {item.label}
                                </span>
                            </div>
                            <p className="text-sm text-gray-500">
                                {item.description}
                            </p>
                        </button>
                    ))}
                </div>
            </section>

            <section className="bg-white border border-gray-200 rounded-xl p-5">
                <h2 className="text-lg font-semibold text-gray-800 mb-4">
                    Report Filters
                </h2>

                <form onSubmit={handlePreview} className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                                Report Type
                            </label>
                            <select
                                value={filters.reportType}
                                onChange={(e) =>
                                    updateFilter("reportType", e.target.value)
                                }
                                className="w-full rounded-lg border border-gray-300 p-2.5"
                            >
                                {REPORTS.map((item) => (
                                    <option
                                        key={item.value}
                                        value={item.value}
                                    >
                                        {item.label}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                                Start Date
                            </label>
                            <input
                                type="date"
                                value={filters.startDate}
                                onChange={(e) =>
                                    updateFilter("startDate", e.target.value)
                                }
                                className="w-full rounded-lg border border-gray-300 p-2.5"
                            />
                        </div>

                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                                End Date
                            </label>
                            <input
                                type="date"
                                value={filters.endDate}
                                onChange={(e) =>
                                    updateFilter("endDate", e.target.value)
                                }
                                className="w-full rounded-lg border border-gray-300 p-2.5"
                            />
                        </div>

                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                                Department ID
                            </label>
                            <input
                                type="number"
                                min="1"
                                value={filters.departmentId}
                                onChange={(e) =>
                                    updateFilter("departmentId", e.target.value)
                                }
                                placeholder="Optional"
                                className="w-full rounded-lg border border-gray-300 p-2.5"
                            />
                        </div>

                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                                Category ID
                            </label>
                            <input
                                type="number"
                                min="1"
                                value={filters.categoryId}
                                onChange={(e) =>
                                    updateFilter("categoryId", e.target.value)
                                }
                                placeholder="Optional"
                                className="w-full rounded-lg border border-gray-300 p-2.5"
                            />
                        </div>

                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                                Equipment ID
                            </label>
                            <input
                                type="number"
                                min="1"
                                value={filters.equipmentId}
                                onChange={(e) =>
                                    updateFilter("equipmentId", e.target.value)
                                }
                                placeholder="Optional"
                                className="w-full rounded-lg border border-gray-300 p-2.5"
                            />
                        </div>
                    </div>

                    <div className="flex flex-wrap gap-3">
                        <button
                            type="submit"
                            disabled={loading}
                            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-white hover:bg-blue-700 disabled:opacity-50"
                        >
                            {loading ? (
                                <FiRefreshCw className="animate-spin" />
                            ) : (
                                <FiSearch />
                            )}
                            {loading ? "Generating..." : "Preview Report"}
                        </button>

                        <button
                            type="button"
                            onClick={() => {
                                setFilters({
                                    reportType: "EQUIPMENT_UTILIZATION",
                                    startDate: "",
                                    endDate: "",
                                    departmentId: "",
                                    categoryId: "",
                                    equipmentId: "",
                                });
                                setSearchParams({});
                                setReport(null);
                                setError("");
                                setSuccess("");
                            }}
                            className="rounded-lg border border-gray-300 px-5 py-2.5 text-gray-700 hover:bg-gray-50"
                        >
                            Clear Filters
                        </button>
                    </div>
                </form>
            </section>

            {error && (
                <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
                >
                    {error}
                </div>
            )}

            {success && (
                <div
                    role="status"
                    className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700"
                >
                    {success}
                </div>
            )}

            {loading && (
                <div className="rounded-lg bg-blue-50 p-5 text-center text-blue-700">
                    Generating report preview...
                </div>
            )}

            {report && !loading && (
                <section className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h2 className="text-xl font-bold text-gray-800">
                                {report.reportTitle || selectedReport?.label}
                            </h2>
                            <p className="text-sm text-gray-500 mt-1">
                                {report.institutionName || ""}
                                {report.filterPeriodSummary
                                    ? ` · ${report.filterPeriodSummary}`
                                    : ""}
                            </p>
                        </div>

                        <div className="flex flex-wrap gap-2">
                            <button
                                type="button"
                                onClick={() => handleExport("PDF")}
                                disabled={!!exporting}
                                className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-white hover:bg-red-700 disabled:opacity-50"
                            >
                                <FiDownload />
                                {exporting === "PDF"
                                    ? "Generating PDF..."
                                    : "Download PDF"}
                            </button>

                            <button
                                type="button"
                                onClick={() => handleExport("EXCEL")}
                                disabled={!!exporting}
                                className="inline-flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2.5 text-white hover:bg-green-700 disabled:opacity-50"
                            >
                                <FiDownload />
                                {exporting === "EXCEL"
                                    ? "Generating Excel..."
                                    : "Download Excel"}
                            </button>
                        </div>
                    </div>

                    {report.summaryKpis?.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                            {report.summaryKpis.map((kpi, index) => (
                                <div
                                    key={`${kpi.label}-${index}`}
                                    className="rounded-xl border border-gray-200 bg-white p-4"
                                >
                                    <p className="text-sm text-gray-500">
                                        {kpi.label}
                                    </p>
                                    <p className="text-2xl font-bold text-gray-800 mt-2">
                                        {kpi.value}
                                    </p>
                                    {kpi.subtitle && (
                                        <p className="text-xs text-gray-500 mt-1">
                                            {kpi.subtitle}
                                        </p>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}

                    {chartData.length > 0 && (
                        <div className="rounded-xl border border-gray-200 bg-white p-5">
                            <h3 className="font-semibold text-gray-800 mb-4">
                                Report Overview
                            </h3>
                            <div className="h-72 w-full">
                                <ResponsiveContainer width="100%" height="100%">
                                    <BarChart data={chartData}>
                                        <CartesianGrid strokeDasharray="3 3" />
                                        <XAxis
                                            dataKey="name"
                                            tick={{ fontSize: 11 }}
                                            interval={0}
                                            angle={-15}
                                            textAnchor="end"
                                            height={65}
                                        />
                                        <YAxis />
                                        <Tooltip />
                                        <Bar
                                            dataKey="value"
                                            fill="#2563eb"
                                            radius={[5, 5, 0, 0]}
                                        />
                                    </BarChart>
                                </ResponsiveContainer>
                            </div>
                        </div>
                    )}

                    <div className="rounded-xl border border-gray-200 bg-white p-5">
                        <h3 className="font-semibold text-gray-800 mb-4">
                            Report Details
                        </h3>

                        {rows.length === 0 ? (
                            <p className="py-8 text-center text-gray-500">
                                No records found for the selected filters.
                            </p>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-max text-sm text-left">
                                    <thead className="bg-gray-50 text-gray-700">
                                        <tr>
                                            {tableHeaders.map((header, index) => (
                                                <th
                                                    key={`${header}-${index}`}
                                                    className="px-4 py-3 font-semibold whitespace-nowrap"
                                                >
                                                    {header}
                                                </th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100">
                                        {rows.map((row, rowIndex) => {
                                            const values = Object.values(row);

                                            return (
                                                <tr
                                                    key={rowIndex}
                                                    className="hover:bg-gray-50"
                                                >
                                                    {tableHeaders.map(
                                                        (_, columnIndex) => (
                                                            <td
                                                                key={columnIndex}
                                                                className="px-4 py-3 whitespace-nowrap text-gray-700"
                                                            >
                                                                {formatValue(
                                                                    values[columnIndex]
                                                                )}
                                                            </td>
                                                        )
                                                    )}
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </section>
            )}
        </div>
    );
}