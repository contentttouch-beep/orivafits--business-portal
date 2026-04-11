import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import {
  Pencil,
  Trash2,
  X,
  Search,
  ChevronLeft,
  ChevronRight,
  Plus,
  Upload,
  Play,
  RefreshCw,
} from "lucide-react";
import http from "../api/http";
import { Card, LoadingBlock } from "../components/UI";

const PAGE_SIZE = 20;

function getRiskBadgeClass(level) {
  if (level === "Low") return "risk-badge low";
  if (level === "Medium") return "risk-badge medium";
  if (level === "High") return "risk-badge high";
  return "risk-badge unknown";
}

function getRowBackground(status) {
  switch (String(status || "NEW").toUpperCase()) {
    case "CONFIRM":
      return "#dcfce7";
    case "HOLD":
      return "#fef3c7";
    case "CANCEL":
      return "#fee2e2";
    default:
      return "#ffffff";
  }
}

function getStatusStyle(status) {
  switch (String(status || "NEW").toUpperCase()) {
    case "CONFIRM":
      return {
        background: "#22c55e",
        color: "#ffffff",
      };
    case "HOLD":
      return {
        background: "#f59e0b",
        color: "#ffffff",
      };
    case "CANCEL":
      return {
        background: "#ef4444",
        color: "#ffffff",
      };
    default:
      return {
        background: "#e5e7eb",
        color: "#111827",
      };
  }
}

function DonutChart({ success = 0, cancelled = 0 }) {
  const total = success + cancelled;
  const percent = total > 0 ? (success / total) * 100 : 0;

  const radius = 70;
  const circumference = 2 * Math.PI * radius;
  const successStroke = (percent / 100) * circumference;
  const cancelledStroke = circumference - successStroke;

  return (
    <div className="risk-chart-wrap">
      <svg width="220" height="220" viewBox="0 0 220 220">
        <g transform="translate(110,110) rotate(-90)">
          <circle
            r={radius}
            cx="0"
            cy="0"
            fill="transparent"
            stroke="#1e293b"
            strokeWidth="20"
          />
          <circle
            r={radius}
            cx="0"
            cy="0"
            fill="transparent"
            stroke="#22c55e"
            strokeWidth="20"
            strokeDasharray={`${successStroke} ${circumference - successStroke}`}
          />
          <circle
            r={radius}
            cx="0"
            cy="0"
            fill="transparent"
            stroke="#ef4444"
            strokeWidth="20"
            strokeDasharray={`${cancelledStroke} ${circumference - cancelledStroke}`}
            strokeDashoffset={-successStroke}
          />
        </g>
      </svg>

      <div className="risk-chart-legend">
        <span className="legend success">Successful</span>
        <span className="legend cancelled">Cancelled</span>
      </div>
    </div>
  );
}

function emptyItem() {
  return {
    sku: "",
    productName: "",
    quantity: 1,
    price: "",
    imageUrl: "",
    imagePublicId: "",
    imageFileData: "",
  };
}

function toSafeNumber(value, fallback = 0) {
  if (value === "" || value === null || value === undefined) return fallback;
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function buildEditItems(order) {
  const rawItems = Array.isArray(order?.items) ? order.items : [];

  if (!rawItems.length) return [emptyItem()];

  return rawItems.map((item) => {
    const qty = Math.max(1, toSafeNumber(item.quantity, 1));
    const rawPrice = item.price;

    return {
      sku: item.sku || "",
      productName: item.productName || "",
      quantity: qty,
      price:
        rawPrice === 0 || rawPrice === "0" || rawPrice === null || rawPrice === undefined
          ? ""
          : String(rawPrice),
      imageUrl: item.imageUrl || "",
      imagePublicId: item.imagePublicId || "",
      imageFileData: "",
    };
  });
}

function formatDateTime(value) {
  if (!value) return "-";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";

  return date.toLocaleString("en-BD", {
    timeZone: "Asia/Dhaka",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

function getDisplayRisk(order) {
  const level = String(order?.riskLevel || "Unknown");
  const checkedAt = order?.riskCheckedAt || null;
  const hasChecked = Boolean(checkedAt);

  return {
    level,
    checkedAt,
    hasChecked,
  };
}

export default function OrdersPage() {
  const [rows, setRows] = useState(null);
  const [search, setSearch] = useState("");
  const [previewImage, setPreviewImage] = useState("");
  const [page, setPage] = useState(1);

  const [deleteId, setDeleteId] = useState(null);
  const [deleteOrderNumber, setDeleteOrderNumber] = useState("");

  const [editOrder, setEditOrder] = useState(null);
  const [editItems, setEditItems] = useState([]);
  const [editDC, setEditDC] = useState("");
  const [editAC, setEditAC] = useState("");
  const [editName, setEditName] = useState("");
  const [editAddress, setEditAddress] = useState("");
  const [editNote, setEditNote] = useState("");
  const [removedImages, setRemovedImages] = useState([]);
  const [editSaving, setEditSaving] = useState(false);
  const [discordSending, setDiscordSending] = useState(false);

  const [riskModalOpen, setRiskModalOpen] = useState(false);
  const [riskLoading, setRiskLoading] = useState(false);
  const [selectedRiskOrder, setSelectedRiskOrder] = useState(null);
  const [riskData, setRiskData] = useState(null);

  const [runningRiskIds, setRunningRiskIds] = useState({});
  const [statusLoadingId, setStatusLoadingId] = useState("");
  const [cancelModalOrder, setCancelModalOrder] = useState(null);
  const [cancelComment, setCancelComment] = useState("");
  const [cancelSubmitting, setCancelSubmitting] = useState(false);

  async function load(keyword = "") {
    const { data } = await http.get("/orders");
    const q = String(keyword || "").trim().toLowerCase();

    if (!q) {
      setRows(data);
      setPage(1);
      return;
    }

    const filtered = data.filter((order) =>
      String(order.orderId || "").toLowerCase().includes(q)
    );

    setRows(filtered);
    setPage(1);
  }

  useEffect(() => {
    load("");
  }, []);

  useEffect(() => {
    const timeout = setTimeout(() => {
      load(search);
    }, 300);

    return () => clearTimeout(timeout);
  }, [search]);

  async function remove(id) {
    await http.delete(`/orders/${id}`);
    toast.success("Order deleted");
    setDeleteId(null);
    setDeleteOrderNumber("");
    load(search);
  }

  function groupItems(items = []) {
    const map = new Map();

    for (const item of items) {
      const key =
        item.sku?.trim() || item.productName?.trim() || item.imageUrl || "unknown";

      if (!map.has(key)) {
        map.set(key, {
          ...item,
          quantity: toSafeNumber(item.quantity, 0),
        });
      } else {
        const existing = map.get(key);
        existing.quantity += toSafeNumber(item.quantity, 0);
      }
    }

    return Array.from(map.values());
  }

  function openEdit(order) {
    setEditOrder(order);
    setEditAC(order.acId || "");
    setEditName(order.customerName || "");
    setEditAddress(order.address || "");
    setEditNote(order.orderNote || "");
    setEditDC(
      order.deliveryCharge === 0 || order.deliveryCharge === "0"
        ? String(order.deliveryCharge)
        : order.deliveryCharge || ""
    );
    setRemovedImages([]);
    setEditItems(buildEditItems(order));
  }

  function closeEdit() {
    setEditOrder(null);
    setEditItems([]);
    setEditDC("");
    setEditAC("");
    setEditName("");
    setEditAddress("");
    setEditNote("");
    setRemovedImages([]);
    setEditSaving(false);
    setDiscordSending(false);
  }

  function addItemBlock() {
    setEditItems((prev) => [...prev, emptyItem()]);
  }

  function removeItemBlock(index) {
    setEditItems((prev) => {
      const current = prev[index];

      if (current?.imagePublicId) {
        setRemovedImages((old) =>
          old.includes(current.imagePublicId) ? old : [...old, current.imagePublicId]
        );
      }

      const updated = prev.filter((_, i) => i !== index);
      return updated.length ? updated : [emptyItem()];
    });
  }

  function updateItemField(index, field, value) {
    setEditItems((prev) =>
      prev.map((item, i) => {
        if (i !== index) return item;

        if (field === "quantity") {
          return {
            ...item,
            quantity: value === "" ? "" : Math.max(1, toSafeNumber(value, 1)),
          };
        }

        if (field === "price") {
          return {
            ...item,
            price: value,
          };
        }

        return {
          ...item,
          [field]: value,
        };
      })
    );
  }

  function readFileAsBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  async function handleItemImageChange(index, file) {
    if (!file) return;

    try {
      const base64 = await readFileAsBase64(file);

      setEditItems((prev) =>
        prev.map((item, i) => {
          if (i !== index) return item;

          if (item.imagePublicId) {
            setRemovedImages((old) =>
              old.includes(item.imagePublicId) ? old : [...old, item.imagePublicId]
            );
          }

          return {
            ...item,
            imageUrl: base64,
            imagePublicId: "",
            imageFileData: base64,
          };
        })
      );
    } catch (error) {
      console.error(error);
      toast.error("Failed to read image");
    }
  }

  async function handleStatusChange(order, nextStatus) {
    const status = String(nextStatus || "NEW").toUpperCase();

    if (status === String(order.status || "NEW").toUpperCase()) {
      return;
    }

    if (status === "CANCEL") {
      setCancelModalOrder(order);
      setCancelComment("");
      return;
    }

    try {
      setStatusLoadingId(order._id);

      await http.put(`/orders/${order._id}`, {
        acId: order.acId || "",
        customerName: order.customerName || "",
        address: order.address || "",
        orderNote: order.orderNote || "",
        deliveryCharge: Math.max(0, toSafeNumber(order.deliveryCharge, 0)),
        removedImages: [],
        sendDiscord: false,
        status,
        items: (order.items || []).map((item) => ({
          sku: item.sku || "",
          productName: item.productName || "",
          quantity: Math.max(1, toSafeNumber(item.quantity, 1)),
          price: Math.max(0, toSafeNumber(item.price, 0)),
          imageUrl: item.imageUrl || "",
          imagePublicId: item.imagePublicId || "",
          imageFileData: "",
        })),
      });

      toast.success(`Order ${status.toLowerCase()} successfully`);
      load(search);
    } catch (error) {
      console.error(error);
      toast.error(error?.response?.data?.message || "Failed to update status");
    } finally {
      setStatusLoadingId("");
    }
  }

  async function submitCancelOrder() {
    if (!cancelModalOrder) return;

    const comment = String(cancelComment || "").trim();

    if (!comment) {
      toast.error("Comment is required");
      return;
    }

    try {
      setCancelSubmitting(true);

      await http.patch(`/orders/${cancelModalOrder._id}/cancel`, {
        cancelComment: comment,
      });

      toast.success("Order cancelled successfully");
      setCancelModalOrder(null);
      setCancelComment("");
      load(search);
    } catch (error) {
      console.error(error);
      toast.error(error?.response?.data?.message || "Failed to cancel order");
    } finally {
      setCancelSubmitting(false);
    }
  }

  async function runRiskCheck(order) {
    try {
      setRunningRiskIds((prev) => ({ ...prev, [order._id]: true }));

      const { data } = await http.post(`/orders/${order._id}/check-risk`);
      const freshRisk = data?.risk || null;

      setRows((prev) =>
        Array.isArray(prev)
          ? prev.map((row) => {
              if (row._id !== order._id) return row;

              return {
                ...row,
                riskLevel: freshRisk?.riskLevel || "Unknown",
                riskColor: freshRisk?.riskColor || "gray",
                riskCheckedAt: freshRisk?.riskCheckedAt || new Date().toISOString(),
                riskSummary: freshRisk?.summary || {
                  total_parcel: 0,
                  success_parcel: 0,
                  cancelled_parcel: 0,
                  success_ratio: 0,
                },
                riskCouriers: Array.isArray(freshRisk?.couriers)
                  ? freshRisk.couriers
                  : [],
                riskReports: Array.isArray(freshRisk?.reports)
                  ? freshRisk.reports
                  : [],
                riskRaw: freshRisk?.raw || null,
              };
            })
          : prev
      );

      if (selectedRiskOrder && String(selectedRiskOrder._id) === String(order._id)) {
        setRiskData(freshRisk);
        setSelectedRiskOrder((prev) =>
          prev
            ? {
                ...prev,
                riskLevel: freshRisk?.riskLevel || "Unknown",
                riskColor: freshRisk?.riskColor || "gray",
                riskCheckedAt: freshRisk?.riskCheckedAt || new Date().toISOString(),
              }
            : prev
        );
      }

      toast.success("Risk checked successfully");
    } catch (error) {
      console.error(error);
      toast.error(error?.response?.data?.message || "Failed to check risk");
    } finally {
      setRunningRiskIds((prev) => ({ ...prev, [order._id]: false }));
    }
  }

  async function openRiskModal(order) {
    try {
      setSelectedRiskOrder(order);
      setRiskModalOpen(true);
      setRiskLoading(true);
      setRiskData(null);

      const { data } = await http.get(`/orders/${order._id}/risk-details`);
      setRiskData(data);
    } catch (error) {
      console.error(error);
      toast.error("Failed to load risk details");
    } finally {
      setRiskLoading(false);
    }
  }

  const totalOrders = rows?.length || 0;
  const totalPages = Math.max(1, Math.ceil(totalOrders / PAGE_SIZE));

  const paginatedRows = useMemo(() => {
    if (!rows) return [];
    const start = (page - 1) * PAGE_SIZE;
    return rows.slice(start, start + PAGE_SIZE);
  }, [rows, page]);

  const totalQty = editItems.reduce(
    (sum, item) => sum + toSafeNumber(item.quantity, 0),
    0
  );

  const totalProductPrice = editItems.reduce(
    (sum, item) =>
      sum + toSafeNumber(item.price, 0) * toSafeNumber(item.quantity, 0),
    0
  );

  const finalTotal = totalProductPrice + toSafeNumber(editDC, 0);

  function getNormalizedItemsForSave() {
    return editItems.map((item) => ({
      sku: String(item.sku || "").trim(),
      productName: String(item.productName || "").trim(),
      quantity: Math.max(1, toSafeNumber(item.quantity, 1)),
      price: Math.max(0, toSafeNumber(item.price, 0)),
      imageUrl: item.imageUrl || "",
      imagePublicId: item.imagePublicId || "",
      imageFileData: item.imageFileData || "",
    }));
  }

  function validateItems(normalizedItems) {
    for (const item of normalizedItems) {
      if (
        !item.sku ||
        !toSafeNumber(item.quantity, 0) ||
        item.price === null ||
        item.price === undefined ||
        String(item.price) === "NaN" ||
        (!item.imageUrl && !item.imageFileData)
      ) {
        toast.error("Each item must have image, SKU, price, and quantity");
        return false;
      }
    }
    return true;
  }

  function updateOrderLocally(updatedOrder) {
    setRows((prev) =>
      Array.isArray(prev)
        ? prev.map((row) => (row._id === updatedOrder._id ? updatedOrder : row))
        : prev
    );

    setEditOrder(updatedOrder);
    setEditAC(updatedOrder.acId || "");
    setEditName(updatedOrder.customerName || "");
    setEditAddress(updatedOrder.address || "");
    setEditNote(updatedOrder.orderNote || "");
    setEditDC(
      updatedOrder.deliveryCharge === 0 || updatedOrder.deliveryCharge === "0"
        ? String(updatedOrder.deliveryCharge)
        : updatedOrder.deliveryCharge || ""
    );
    setEditItems(buildEditItems(updatedOrder));
    setRemovedImages([]);
  }

  async function applyUpdate() {
    if (!editOrder) return;

    const normalizedItems = getNormalizedItemsForSave();

    if (!validateItems(normalizedItems)) return;

    try {
      setEditSaving(true);

      const { data } = await http.put(`/orders/${editOrder._id}`, {
        acId: editAC,
        customerName: editName,
        address: editAddress,
        orderNote: editNote,
        deliveryCharge: Math.max(0, toSafeNumber(editDC, 0)),
        removedImages,
        sendDiscord: false,
        status: editOrder.status || "NEW",
        items: normalizedItems.map((item) => ({
          sku: item.sku,
          productName: item.productName,
          quantity: item.quantity,
          price: item.price,
          imageUrl: item.imageFileData ? "" : item.imageUrl,
          imagePublicId: item.imagePublicId || "",
          imageFileData: item.imageFileData || "",
        })),
      });

      updateOrderLocally(data);
      toast.success("Order updated successfully");
    } catch (error) {
      console.error(error);
      toast.error(error?.response?.data?.message || "Failed to update order");
    } finally {
      setEditSaving(false);
    }
  }

  async function sendDiscordAfterSave() {
    if (!editOrder) return;

    const normalizedItems = getNormalizedItemsForSave();

    if (!validateItems(normalizedItems)) return;

    try {
      setDiscordSending(true);

      const { data } = await http.put(`/orders/${editOrder._id}`, {
        acId: editAC,
        customerName: editName,
        address: editAddress,
        orderNote: editNote,
        deliveryCharge: Math.max(0, toSafeNumber(editDC, 0)),
        removedImages,
        sendDiscord: true,
        status: editOrder.status || "NEW",
        items: normalizedItems.map((item) => ({
          sku: item.sku,
          productName: item.productName,
          quantity: item.quantity,
          price: item.price,
          imageUrl: item.imageFileData ? "" : item.imageUrl,
          imagePublicId: item.imagePublicId || "",
          imageFileData: item.imageFileData || "",
        })),
      });

      updateOrderLocally(data);
      toast.success("Sent to Discord successfully");
    } catch (error) {
      console.error(error);
      toast.error(error?.response?.data?.message || "Failed to send Discord");
    } finally {
      setDiscordSending(false);
    }
  }

  if (!rows) return <LoadingBlock lines={8} />;

  return (
    <>
      <Card
        title={`Orders (${totalOrders})`}
        right={
          <div className="prediction-toolbar">
            <div className="prediction-search-box">
              <Search size={16} className="prediction-search-icon" />
              <input
                placeholder="Search by Order ID"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="prediction-search-input"
              />
              {search && (
                <button
                  type="button"
                  className="prediction-clear-btn"
                  onClick={() => {
                    setSearch("");
                    load("");
                  }}
                  title="Clear"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>
        }
      >
        <table className="table">
          <thead>
            <tr>
              <th>Order Number</th>
              <th>Day &amp; Time</th>
              <th>Image</th>
              <th>SKU</th>
              <th>Customer</th>
              <th>Phone</th>
              <th className="text-center">Risk</th>
              <th>Address</th>
              <th className="text-center">PP</th>
              <th className="text-center">DC</th>
              <th className="text-center">Total</th>
              <th className="text-center">Quantity</th>
              <th className="text-center">Status</th>
              <th className="text-center">Actions</th>
            </tr>
          </thead>

          <tbody>
            {paginatedRows.map((o) => {
              const groupedItems = groupItems(o.items || []);
              const displayRisk = getDisplayRisk(o);

              const skuText = groupedItems
                .map((item) => item.sku)
                .filter(Boolean)
                .join(", ");

              const qty = (o.items || []).reduce(
                (sum, item) => sum + toSafeNumber(item.quantity, 0),
                0
              );

              const isRunningRisk = Boolean(runningRiskIds[o._id]);
              const status = String(o.status || "NEW").toUpperCase();
              const statusStyle = getStatusStyle(status);

              return (
                <tr
                  key={o._id}
                  style={{
                    background: getRowBackground(status),
                  }}
                >
                  <td>{o.orderId}</td>
                  <td>{o.orderDateText || formatDateTime(o.orderDate)}</td>

                  <td>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      {groupedItems.map((item, index) =>
                        item.imageUrl ? (
                          <div
                            key={`${o._id}-${item.sku || index}`}
                            style={{
                              display: "flex",
                              flexDirection: "column",
                              alignItems: "center",
                              gap: 4,
                            }}
                          >
                            <img
                              src={item.imageUrl}
                              alt={item.productName || "product"}
                              title={item.productName || ""}
                              onClick={() => setPreviewImage(item.imageUrl)}
                              style={{
                                width: 45,
                                height: 45,
                                objectFit: "cover",
                                borderRadius: 8,
                                border: "1px solid #e5e7eb",
                                cursor: "pointer",
                                display: "block",
                              }}
                            />
                            {item.quantity > 1 && (
                              <span
                                style={{
                                  fontSize: 12,
                                  fontWeight: 700,
                                  color: "#111827",
                                  lineHeight: 1,
                                }}
                              >
                                ({item.quantity})
                              </span>
                            )}
                          </div>
                        ) : null
                      )}
                    </div>
                  </td>

                  <td>{skuText || "-"}</td>
                  <td>{o.customerName}</td>
                  <td>{o.phone}</td>

                  <td className="text-center">
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 6,
                        flexWrap: "nowrap",
                        whiteSpace: "nowrap",
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => runRiskCheck(o)}
                        disabled={isRunningRisk}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 4,
                          height: 26,
                          padding: "0 8px",
                          borderRadius: 999,
                          border: "none",
                          background: "#111827",
                          color: "#ffffff",
                          cursor: isRunningRisk ? "not-allowed" : "pointer",
                          fontWeight: 600,
                          fontSize: 11,
                          opacity: isRunningRisk ? 0.7 : 1,
                          whiteSpace: "nowrap",
                          flexShrink: 0,
                        }}
                      >
                        {isRunningRisk ? (
                          <>
                            <RefreshCw size={11} className="spin" />
                            Run
                          </>
                        ) : (
                          <>
                            <Play size={11} />
                            Run
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        className={getRiskBadgeClass(displayRisk.level)}
                        onClick={() => {
                          if (displayRisk.hasChecked) openRiskModal(o);
                        }}
                        disabled={!displayRisk.hasChecked}
                        style={{
                          cursor: displayRisk.hasChecked ? "pointer" : "default",
                          minWidth: 65,
                          height: 26,
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: 11,
                          fontWeight: 600,
                          whiteSpace: "nowrap",
                          flexShrink: 0,
                        }}
                        title={
                          displayRisk.hasChecked
                            ? `Last checked: ${formatDateTime(displayRisk.checkedAt)}`
                            : "Unknown"
                        }
                      >
                        {displayRisk.hasChecked ? displayRisk.level : "Unknown"}
                      </button>
                    </div>
                  </td>

                  <td>{o.address || "-"}</td>
                  <td className="text-center">{o.productPrice ?? "-"}</td>
                  <td className="text-center">{o.deliveryCharge ?? "-"}</td>
                  <td className="text-center">{o.total ?? "-"}</td>
                  <td className="text-center">{qty}</td>

                  <td className="text-center">
                    <select
                      value={status}
                      onChange={(e) => handleStatusChange(o, e.target.value)}
                      disabled={statusLoadingId === o._id}
                      style={{
                        minWidth: 10,
                        height: 28,
                        border: "none",
                        borderRadius: 999,
                        padding: "0 12px",
                        cursor: "pointer",
                        fontWeight: 500,
                        outline: "none",
                        ...statusStyle,
                      }}
                    >
                      <option value="NEW">New</option>
                      <option value="CONFIRM">Confirm</option>
                      <option value="HOLD">Hold</option>
                      <option value="CANCEL">Cancel</option>
                    </select>
                  </td>

                  <td>
                    <div className="actions">
                      <button
                        className="icon-btn"
                        title="Edit"
                        onClick={() => openEdit(o)}
                      >
                        <Pencil size={16} />
                      </button>

                      <button
                        className="icon-btn danger"
                        title="Delete"
                        onClick={() => {
                          setDeleteId(o._id);
                          setDeleteOrderNumber(o.orderId);
                        }}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}

            {!paginatedRows.length && (
              <tr>
                <td colSpan={14} style={{ textAlign: "center", padding: 24 }}>
                  No orders found
                </td>
              </tr>
            )}
          </tbody>
        </table>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginTop: 16,
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div style={{ color: "#6b7280", fontWeight: 600 }}>
            Total Orders: {totalOrders}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button
              className="icon-btn"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1}
              title="Previous"
              type="button"
            >
              <ChevronLeft size={16} />
            </button>

            <div style={{ minWidth: 90, textAlign: "center", fontWeight: 700 }}>
              {page} / {totalPages}
            </div>

            <button
              className="icon-btn"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
              title="Next"
              type="button"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </Card>

      {cancelModalOrder && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.45)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 10001,
            padding: 20,
          }}
          onClick={() => {
            if (!cancelSubmitting) {
              setCancelModalOrder(null);
              setCancelComment("");
            }
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "min(520px, 96vw)",
              background: "#fff",
              borderRadius: 16,
              boxShadow: "0 20px 60px rgba(0,0,0,0.24)",
              padding: 24,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 14,
              }}
            >
              <h3 style={{ margin: 0 }}>Cancel Order</h3>

              <button
                type="button"
                className="icon-btn danger"
                disabled={cancelSubmitting}
                onClick={() => {
                  setCancelModalOrder(null);
                  setCancelComment("");
                }}
              >
                <X size={16} />
              </button>
            </div>

            <div
              style={{
                fontSize: 18,
                fontWeight: 800,
                color: "#111827",
                marginBottom: 14,
              }}
            >
              {cancelModalOrder.orderId} cancel ❌
            </div>

            <div style={{ marginBottom: 8, fontWeight: 700 }}>Comment</div>

            <textarea
              value={cancelComment}
              onChange={(e) => setCancelComment(e.target.value)}
              placeholder="Write cancel comment"
              style={{
                width: "100%",
                minHeight: 110,
                border: "1px solid #d1d5db",
                borderRadius: 10,
                padding: "12px 14px",
                outline: "none",
                resize: "vertical",
              }}
            />

            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                gap: 12,
                marginTop: 18,
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setCancelModalOrder(null);
                  setCancelComment("");
                }}
                disabled={cancelSubmitting}
                style={secondaryBtn}
              >
                Close
              </button>

              <button
                type="button"
                onClick={submitCancelOrder}
                disabled={cancelSubmitting}
                style={{
                  background: "#ef4444",
                  color: "#fff",
                  padding: "10px 16px",
                  border: "none",
                  borderRadius: 10,
                  cursor: "pointer",
                  fontWeight: 700,
                }}
              >
                {cancelSubmitting ? "Sending..." : "Send Discord"}
              </button>
            </div>
          </div>
        </div>
      )}

      {riskModalOpen && (
        <div className="risk-modal-overlay" onClick={() => setRiskModalOpen(false)}>
          <div className="risk-modal-box" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="icon-btn danger"
              onClick={() => setRiskModalOpen(false)}
              style={{ position: "absolute", top: 16, right: 16 }}
            >
              <X size={18} />
            </button>

            <div className="risk-modal-header">
              <h2>
                Risk Details{" "}
                {selectedRiskOrder?.orderId ? `- ${selectedRiskOrder.orderId}` : ""}
              </h2>
              <p>{selectedRiskOrder?.phone || "-"}</p>

              <div
                style={{
                  marginTop: 8,
                  fontSize: 13,
                  color: "#94a3b8",
                  fontWeight: 600,
                }}
              >
                Last checked:{" "}
                {riskData?.riskCheckedAt
                  ? formatDateTime(riskData.riskCheckedAt)
                  : selectedRiskOrder?.riskCheckedAt
                  ? formatDateTime(selectedRiskOrder.riskCheckedAt)
                  : "Not checked yet"}
              </div>

              <div style={{ marginTop: 14 }}>
                <button
                  type="button"
                  onClick={() => {
                    if (selectedRiskOrder) {
                      runRiskCheck(selectedRiskOrder);
                    }
                  }}
                  disabled={
                    !selectedRiskOrder || Boolean(runningRiskIds[selectedRiskOrder?._id])
                  }
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 8,
                    border: "none",
                    borderRadius: 10,
                    padding: "10px 14px",
                    background: "#2563eb",
                    color: "#fff",
                    fontWeight: 700,
                    cursor:
                      !selectedRiskOrder ||
                      Boolean(runningRiskIds[selectedRiskOrder?._id])
                        ? "not-allowed"
                        : "pointer",
                    opacity:
                      !selectedRiskOrder ||
                      Boolean(runningRiskIds[selectedRiskOrder?._id])
                        ? 0.7
                        : 1,
                  }}
                >
                  <RefreshCw
                    size={15}
                    className={
                      selectedRiskOrder && runningRiskIds[selectedRiskOrder._id]
                        ? "spin"
                        : ""
                    }
                  />
                  {selectedRiskOrder && runningRiskIds[selectedRiskOrder._id]
                    ? "Refreshing..."
                    : "Refresh"}
                </button>
              </div>
            </div>

            {(riskLoading || !riskData) && <LoadingBlock lines={6} />}

            {!riskLoading && riskData && (
              <>
                <div className="risk-summary-grid">
                  <div className="risk-summary-card">
                    <div className="risk-summary-title">Total Orders</div>
                    <div className="risk-summary-value">
                      {riskData.summary?.total_parcel ?? 0}
                    </div>
                    <div className="risk-summary-sub">All time</div>
                  </div>

                  <div className="risk-summary-card success">
                    <div className="risk-summary-title">Successful</div>
                    <div className="risk-summary-value">
                      {riskData.summary?.success_parcel ?? 0}
                    </div>
                    <div className="risk-summary-sub">Delivered</div>
                  </div>

                  <div className="risk-summary-card cancelled">
                    <div className="risk-summary-title">Cancelled</div>
                    <div className="risk-summary-value">
                      {riskData.summary?.cancelled_parcel ?? 0}
                    </div>
                    <div className="risk-summary-sub">Failed</div>
                  </div>

                  <div className="risk-summary-card rate">
                    <div className="risk-summary-title">Success Rate</div>
                    <div className="risk-summary-value">
                      {Number(riskData.summary?.success_ratio || 0).toFixed(1)}%
                    </div>
                    <div className="risk-progress">
                      <div
                        className="risk-progress-fill"
                        style={{
                          width: `${Math.min(
                            100,
                            Number(riskData.summary?.success_ratio || 0)
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>

                <div className="risk-level-row">
                  <span className={getRiskBadgeClass(riskData.riskLevel)}>
                    {riskData.riskLevel} Risk
                  </span>
                </div>

                <div className="risk-details-grid">
                  <div className="risk-panel">
                    <div className="risk-panel-title">Courier</div>

                    <table className="risk-table">
                      <thead>
                        <tr>
                          <th>Courier</th>
                          <th>Total</th>
                          <th>Success</th>
                          <th>Cancel</th>
                        </tr>
                      </thead>
                      <tbody>
                        {riskData.couriers?.map((courier) => (
                          <tr key={courier.key}>
                            <td>
                              <div className="risk-courier-cell">
                                {courier.logo ? (
                                  <img src={courier.logo} alt={courier.name} />
                                ) : null}
                                <span>{courier.name}</span>
                              </div>
                            </td>
                            <td>{courier.total_parcel}</td>
                            <td className="success-text">{courier.success_parcel}</td>
                            <td className="cancelled-text">
                              {courier.cancelled_parcel}
                            </td>
                          </tr>
                        ))}

                        <tr className="risk-total-row">
                          <td>Total</td>
                          <td>{riskData.summary?.total_parcel ?? 0}</td>
                          <td className="success-text">
                            {riskData.summary?.success_parcel ?? 0}
                          </td>
                          <td className="cancelled-text">
                            {riskData.summary?.cancelled_parcel ?? 0}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <div className="risk-panel dark">
                    <div className="risk-panel-title">Delivery Status</div>
                    <DonutChart
                      success={Number(riskData.summary?.success_parcel || 0)}
                      cancelled={Number(riskData.summary?.cancelled_parcel || 0)}
                    />
                  </div>
                </div>

                {!!riskData.reports?.length && (
                  <div
                    style={{
                      marginTop: 18,
                      borderRadius: 16,
                      background: "#fff7ed",
                      border: "1px solid #fdba74",
                      padding: 16,
                    }}
                  >
                    <div
                      style={{
                        fontWeight: 800,
                        color: "#9a3412",
                        marginBottom: 10,
                      }}
                    >
                      Reports
                    </div>

                    <div
                      style={{
                        display: "grid",
                        gap: 10,
                      }}
                    >
                      {riskData.reports.map((report, index) => (
                        <div
                          key={report.id || index}
                          style={{
                            background: "#ffffff",
                            border: "1px solid #fed7aa",
                            borderRadius: 12,
                            padding: 12,
                          }}
                        >
                          <div
                            style={{
                              fontWeight: 700,
                              color: "#111827",
                              marginBottom: 4,
                            }}
                          >
                            {report.name || "Reported Case"}
                          </div>

                          <div
                            style={{
                              fontSize: 14,
                              color: "#374151",
                              marginBottom: 6,
                            }}
                          >
                            {report.details || "-"}
                          </div>

                          <div
                            style={{
                              display: "flex",
                              gap: 14,
                              flexWrap: "wrap",
                              fontSize: 12,
                              color: "#6b7280",
                              fontWeight: 600,
                            }}
                          >
                            <span>Courier: {report.courierName || "-"}</span>
                            <span>
                              Date: {report.created_at ? formatDateTime(report.created_at) : "-"}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {previewImage && (
        <div
          onClick={() => setPreviewImage("")}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.65)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
            padding: 20,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: "relative",
              background: "#fff",
              padding: 16,
              borderRadius: 16,
              maxWidth: "90vw",
              maxHeight: "90vh",
            }}
          >
            <button
              type="button"
              className="icon-btn danger"
              onClick={() => setPreviewImage("")}
              style={{
                position: "absolute",
                top: 10,
                right: 10,
                zIndex: 2,
              }}
            >
              <X size={18} />
            </button>

            <img
              src={previewImage}
              alt="Preview"
              style={{
                maxWidth: "80vw",
                maxHeight: "80vh",
                objectFit: "contain",
                borderRadius: 12,
                display: "block",
              }}
            />
          </div>
        </div>
      )}

      {deleteId && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.45)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
          }}
        >
          <div
            style={{
              background: "#fff",
              padding: 30,
              borderRadius: 14,
              width: 340,
              textAlign: "center",
              boxShadow: "0 10px 40px rgba(0,0,0,0.2)",
            }}
          >
            <h3 style={{ marginBottom: 15 }}>Delete Order</h3>

            <p style={{ fontSize: 15, color: "#374151", lineHeight: 1.6 }}>
              Are you sure you want to delete order <b>{deleteOrderNumber}</b>?
            </p>

            <div
              style={{
                display: "flex",
                justifyContent: "center",
                gap: 12,
                marginTop: 20,
              }}
            >
              <button
                onClick={() => {
                  setDeleteId(null);
                  setDeleteOrderNumber("");
                }}
                style={{
                  background: "#e5e7eb",
                  color: "#111827",
                  padding: "8px 16px",
                  border: "none",
                  borderRadius: 8,
                  cursor: "pointer",
                  fontWeight: 600,
                }}
              >
                Cancel
              </button>

              <button
                onClick={() => remove(deleteId)}
                style={{
                  background: "#ef4444",
                  color: "#fff",
                  padding: "8px 16px",
                  border: "none",
                  borderRadius: 8,
                  cursor: "pointer",
                  fontWeight: 600,
                }}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {editOrder && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.55)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 10000,
            padding: 20,
          }}
        >
          <div
            style={{
              background: "#fff",
              width: "min(1200px, 96vw)",
              maxHeight: "92vh",
              overflowY: "auto",
              borderRadius: 18,
              padding: 24,
              boxShadow: "0 20px 60px rgba(0,0,0,0.24)",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 20,
              }}
            >
              <h3 style={{ margin: 0 }}>Edit Order {editOrder.orderId}</h3>
              <button className="icon-btn danger" onClick={closeEdit}>
                <X size={18} />
              </button>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                gap: 16,
                marginBottom: 20,
              }}
            >
              <div>
                <label style={{ display: "block", fontWeight: 700, marginBottom: 6 }}>
                  AC
                </label>
                <input
                  value={editAC}
                  onChange={(e) => setEditAC(e.target.value)}
                  style={inputStyle}
                />
              </div>

              <div>
                <label style={{ display: "block", fontWeight: 700, marginBottom: 6 }}>
                  Order Number
                </label>
                <input value={editOrder.orderId || ""} disabled style={inputStyleDisabled} />
              </div>

              <div>
                <label style={{ display: "block", fontWeight: 700, marginBottom: 6 }}>
                  Name
                </label>
                <input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  style={inputStyle}
                />
              </div>

              <div>
                <label style={{ display: "block", fontWeight: 700, marginBottom: 6 }}>
                  Phone
                </label>
                <input value={editOrder.phone || ""} disabled style={inputStyleDisabled} />
              </div>

              <div style={{ gridColumn: "1 / -1" }}>
                <label style={{ display: "block", fontWeight: 700, marginBottom: 6 }}>
                  Address
                </label>
                <textarea
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                  style={textareaStyle}
                />
              </div>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 14,
                gap: 12,
                flexWrap: "wrap",
              }}
            >
              <h4 style={{ margin: 0 }}>Items</h4>
              <button
                type="button"
                onClick={addItemBlock}
                className="primary-btn small"
                style={{ display: "inline-flex", gap: 8, alignItems: "center" }}
              >
                <Plus size={16} />
                Add Image
              </button>
            </div>

            <div
              style={{
                display: "grid",
                gap: 16,
                marginBottom: 20,
              }}
            >
              {editItems.map((item, index) => (
                <div
                  key={index}
                  style={{
                    border: "1px solid #e5e7eb",
                    borderRadius: 16,
                    padding: 14,
                    display: "grid",
                    gridTemplateColumns: "130px 1fr",
                    gap: 14,
                    alignItems: "start",
                  }}
                >
                  <div>
                    <div
                      style={{
                        position: "relative",
                        width: 96,
                        height: 96,
                        margin: "0 auto",
                        borderRadius: 12,
                        overflow: "hidden",
                        border: "1px solid #d1d5db",
                        background: "#f8fafc",
                      }}
                    >
                      {item.imageUrl ? (
                        <img
                          src={item.imageUrl}
                          alt={item.sku || "item"}
                          onClick={() => setPreviewImage(item.imageUrl)}
                          style={{
                            width: "100%",
                            height: "100%",
                            objectFit: "cover",
                            display: "block",
                            cursor: "pointer",
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            width: "100%",
                            height: "100%",
                            display: "grid",
                            placeItems: "center",
                            color: "#6b7280",
                            fontWeight: 700,
                            fontSize: 14,
                          }}
                        >
                          No Image
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => removeItemBlock(index)}
                        className="icon-btn danger"
                        style={{
                          position: "absolute",
                          top: 6,
                          right: 6,
                          zIndex: 2,
                        }}
                      >
                        <X size={14} />
                      </button>
                    </div>

                    <div
                      style={{
                        marginTop: 8,
                        textAlign: "center",
                        fontWeight: 700,
                        fontSize: 14,
                        wordBreak: "break-word",
                      }}
                    >
                      {item.sku || "SKU ID"}
                    </div>
                  </div>

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                      gap: 12,
                      alignContent: "start",
                    }}
                  >
                    <div>
                      <label style={{ display: "block", fontWeight: 700, marginBottom: 6 }}>
                        SKU
                      </label>
                      <input
                        value={item.sku}
                        onChange={(e) => updateItemField(index, "sku", e.target.value)}
                        style={inputStyle}
                      />
                    </div>

                    <div>
                      <label style={{ display: "block", fontWeight: 700, marginBottom: 6 }}>
                        Quantity
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={item.quantity}
                        onChange={(e) => updateItemField(index, "quantity", e.target.value)}
                        style={inputStyle}
                      />
                    </div>

                    <div>
                      <label style={{ display: "block", fontWeight: 700, marginBottom: 6 }}>
                        Price
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={item.price}
                        onChange={(e) => updateItemField(index, "price", e.target.value)}
                        placeholder=""
                        style={inputStyle}
                      />
                    </div>

                    <div>
                      <label style={{ display: "block", fontWeight: 700, marginBottom: 6 }}>
                        Change / Add Image
                      </label>
                      <label style={uploadStyle}>
                        <Upload size={16} />
                        Upload
                        <input
                          type="file"
                          accept="image/*"
                          style={{ display: "none" }}
                          onChange={(e) => handleItemImageChange(index, e.target.files?.[0])}
                        />
                      </label>
                    </div>
                  </div>
                </div>
              ))}

              {!editItems.length && (
                <div
                  style={{
                    border: "1px dashed #cbd5e1",
                    borderRadius: 16,
                    padding: 24,
                    textAlign: "center",
                    color: "#64748b",
                    fontWeight: 700,
                  }}
                >
                  No items. Click "Add Image".
                </div>
              )}
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
                gap: 16,
                marginBottom: 20,
              }}
            >
              <div>
                <label style={{ display: "block", fontWeight: 700, marginBottom: 6 }}>
                  Total Quantity
                </label>
                <input value={totalQty} disabled style={inputStyleDisabled} />
              </div>

              <div>
                <label style={{ display: "block", fontWeight: 700, marginBottom: 6 }}>
                  Total Price
                </label>
                <input value={totalProductPrice} disabled style={inputStyleDisabled} />
              </div>

              <div>
                <label style={{ display: "block", fontWeight: 700, marginBottom: 6 }}>
                  Delivery Charge (DC)
                </label>
                <input
                  type="number"
                  min="0"
                  value={editDC}
                  onChange={(e) => setEditDC(e.target.value)}
                  style={inputStyle}
                />
              </div>

              <div>
                <label style={{ display: "block", fontWeight: 700, marginBottom: 6 }}>
                  Total Amount
                </label>
                <input value={finalTotal} disabled style={inputStyleDisabled} />
              </div>

              <div style={{ gridColumn: "1 / -1" }}>
                <label style={{ display: "block", fontWeight: 700, marginBottom: 6 }}>
                  Note
                </label>
                <textarea
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  style={textareaStyle}
                />
              </div>
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                gap: 12,
                flexWrap: "wrap",
              }}
            >
              <button
                onClick={applyUpdate}
                className="primary-btn"
                disabled={editSaving || discordSending}
              >
                {editSaving ? "Saving..." : "Apply"}
              </button>

              <button
                onClick={closeEdit}
                disabled={editSaving || discordSending}
                style={secondaryBtn}
              >
                Cancel
              </button>

              <button
                onClick={sendDiscordAfterSave}
                disabled={editSaving || discordSending}
                style={discordBtn}
              >
                {discordSending ? "Sending..." : "Send Discord"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

const inputStyle = {
  width: "100%",
  height: 40,
  border: "1px solid #d1d5db",
  borderRadius: 10,
  padding: "0 12px",
  outline: "none",
  background: "#fff",
};

const inputStyleDisabled = {
  ...inputStyle,
  background: "#f3f4f6",
  color: "#6b7280",
};

const textareaStyle = {
  width: "100%",
  minHeight: 90,
  border: "1px solid #d1d5db",
  borderRadius: 10,
  padding: "10px 12px",
  outline: "none",
  background: "#fff",
  resize: "vertical",
};

const uploadStyle = {
  width: "100%",
  height: 40,
  border: "1px solid #d1d5db",
  borderRadius: 10,
  padding: "0 12px",
  background: "#fff",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 8,
  cursor: "pointer",
};

const secondaryBtn = {
  background: "#e5e7eb",
  color: "#111827",
  padding: "10px 16px",
  border: "none",
  borderRadius: 10,
  cursor: "pointer",
  fontWeight: 700,
};

const discordBtn = {
  background: "#5865f2",
  color: "#fff",
  padding: "10px 16px",
  border: "none",
  borderRadius: 10,
  cursor: "pointer",
  fontWeight: 700,
};