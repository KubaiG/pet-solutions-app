import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "./supabaseClient";

// ---- Settings ----
const COMMISSION_RATE = 0.05; // 5%

// ---- Helpers ----
const money = (n) =>
  Number.isFinite(+n)
    ? new Intl.NumberFormat("en-KE", { style: "currency", currency: "KES" }).format(+n)
    : "-";
const todayISO = () => new Date().toISOString().slice(0, 10);

// ---- Auth (email + password; magic link optional) ----
function AuthGate({ children }) {
  const [user, setUser] = useState(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUser(data.user));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setUser(s?.user ?? null));
    return () => sub.subscription.unsubscribe();
  }, []);

  if (user) return <>{children}</>;

  return (
    <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#f7f7f7" }}>
      <div style={{ width: 360, background: "#fff", border: "1px solid #eee", borderRadius: 16, padding: 20 }}>
        <div style={{ fontWeight: 600, fontSize: 18, marginBottom: 8 }}>Pet Solutions — Sign in</div>
        <div style={{ display: "grid", gap: 8 }}>
          <input
            placeholder="you@email.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            style={{ padding: 10, borderRadius: 10, border: "1px solid #ddd" }}
          />
          <input
            placeholder="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            style={{ padding: 10, borderRadius: 10, border: "1px solid #ddd" }}
          />
          <button
            onClick={async () => {
              const { error } = await supabase.auth.signInWithPassword({ email, password });
              if (error) alert(error.message);
            }}
            style={{
              padding: "10px 14px",
              borderRadius: 14,
              background: "#111",
              color: "#fff",
              border: "none",
              cursor: "pointer",
            }}
          >
            Sign in
          </button>

          <div style={{ fontSize: 12, color: "#666", paddingTop: 8 }}>Or use a magic link:</div>
          <button
            onClick={async () => {
              const { error } = await supabase.auth.signInWithOtp({
                email,
                options: { emailRedirectTo: window.location.origin },
              });
              if (error) alert(error.message);
              else alert("Check your email for the sign-in link.");
            }}
            style={{
              padding: "10px 14px",
              borderRadius: 14,
              background: "#fff",
              color: "#111",
              border: "1px solid #ddd",
              cursor: "pointer",
            }}
          >
            Send magic link
          </button>
        </div>
      </div>
    </div>
  );
}

// ---- App ----
export default function App() {
  return (
    <AuthGate>
      <SalesApp />
    </AuthGate>
  );
}

function SalesApp() {
  const [user, setUser] = useState(null);

  // catalog
  const [categories, setCategories] = useState([]); // [{id,name}]
  const [items, setItems] = useState([]); // [{id,name,price,category_id}]

  // sales data
  const [sales, setSales] = useState([]);

  // form
  const [categoryId, setCategoryId] = useState("");
  const [itemId, setItemId] = useState("");
  const [unitPrice, setUnitPrice] = useState(0);
  const [qty, setQty] = useState(1);
  const [amount, setAmount] = useState(0);
  const [saleDate, setSaleDate] = useState(todayISO());
  const [salesperson, setSalesperson] = useState("");
  const [notes, setNotes] = useState("");

  // filters
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  // init
  useEffect(() => {
    (async () => {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData?.user) return;
      setUser(userData.user);

      // preload catalog
      const { data: cats } = await supabase
        .from("categories")
        .select("id,name,active")
        .eq("active", true)
        .order("name");
      setCategories(cats || []);

      const { data: its } = await supabase
        .from("items")
        .select("id,name,price,category_id,active")
        .eq("active", true)
        .order("name");
      setItems(its || []);

      // load my sales (RLS applies)
      await loadSales();

      // guess salesperson from email (editable)
      const guessed = userData.user.email?.split("@")[0]?.replace(/[._-]/g, " ");
      if (!salesperson && guessed) setSalesperson(titleCase(guessed));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function loadSales() {
    const { data, error } = await supabase
      .from("sales")
      .select(
        "id,salesperson,category,item_id,quantity,unit_price,amount,sale_date,notes,created_at"
      )
      .order("sale_date", { ascending: false });
    if (error) console.error(error);
    setSales(data || []);
  }

  // when item changes, set price + category automatically
  useEffect(() => {
    if (!itemId) return;
    const itm = items.find((i) => i.id === itemId);
    if (itm) {
      setUnitPrice(Number(itm.price) || 0);
      setCategoryId(itm.category_id || "");
    }
  }, [itemId, items]);

  // compute amount
  useEffect(() => {
    setAmount(Number(qty || 0) * Number(unitPrice || 0));
  }, [qty, unitPrice]);

  const itemsForCategory = useMemo(
    () => items.filter((i) => i.category_id === categoryId),
    [items, categoryId]
  );

  const filteredSales = useMemo(() => {
    return sales.filter((s) => {
      if (from && new Date(s.sale_date) < new Date(from)) return false;
      if (to && new Date(s.sale_date) > new Date(to)) return false;
      return true;
    });
  }, [sales, from, to]);

  const totals = useMemo(() => {
    const totalSales = filteredSales.reduce((a, b) => a + Number(b.amount || 0), 0);
    const totalCommission = filteredSales.reduce(
      (a, b) => a + Math.ceil(Number(b.amount || 0) * COMMISSION_RATE),
      0
    );
    return { totalSales, totalCommission, count: filteredSales.length };
  }, [filteredSales]);

  async function addSale() {
    if (!user) return;
    if (!itemId || !categoryId || !amount || !salesperson) {
      alert("Fill in category, item, quantity, and salesperson.");
      return;
    }
    const catName = categories.find((c) => c.id === categoryId)?.name || "";

    const { error } = await supabase.from("sales").insert([
      {
        salesperson,
        category: catName, // keep a plain text for quick reports
        item_id: itemId,
        quantity: Number(qty),
        unit_price: Number(unitPrice),
        amount: Number(amount),
        sale_date: saleDate,
        notes,
        created_by: user.id,
      },
    ]);

    // ---- NEW: show exact server error if insert fails ----
    if (error) {
      console.error("Insert error:", error);
      alert(error.message); // <-- shows Postgres/Supabase reason (constraint, missing column, etc.)
      return;
    }

    // reset part of form
    setQty(1);
    setNotes("");
    await loadSales();
  }

  async function deleteSale(id) {
    const { error } = await supabase.from("sales").delete().eq("id", id);
    if (error) alert(error.message);
    else loadSales();
  }

  function exportCSV() {
    const headers = [
      "sale_date",
      "salesperson",
      "category",
      "item_name",
      "item_id",
      "quantity",
      "unit_price",
      "amount",
      "commission",
      "notes",
    ];
    const rows = filteredSales.map((s) => {
      const itemName = items.find((i) => i.id === s.item_id)?.name || "";
      return [
        s.sale_date,
        s.salesperson,
        s.category,
        itemName,
        s.item_id,
        s.quantity,
        s.unit_price,
        s.amount,
        (Number(s.amount) * COMMISSION_RATE).toFixed(2),
        (s.notes || "").replace(/\n/g, " "),
      ];
    });
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `pet-solutions-sales-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  }

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto", padding: 16, fontFamily: "system-ui, sans-serif" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 12 }}>
        <div>
          <div style={{ fontSize: 20, fontWeight: 600 }}>Pet Solutions — Sales & Commissions</div>
          <div style={{ fontSize: 13, color: "#666" }}>
            Commission rate: {(COMMISSION_RATE * 100).toFixed(0)}%
          </div>
        </div>
        <div style={{ fontSize: 13, color: "#444" }}>
          Logged in as <b>{user?.email}</b>{" "}
          <button
            onClick={async () => {
              await supabase.auth.signOut();
              location.reload();
            }}
            style={{ marginLeft: 8, textDecoration: "underline", cursor: "pointer", background: "none", border: "none" }}
          >
            Sign out
          </button>
        </div>
      </div>

      {/* Add sale */}
      <div style={{ background: "#fff", border: "1px solid #eee", borderRadius: 16, padding: 16, marginBottom: 16 }}>
        <div style={{ fontWeight: 600, marginBottom: 8 }}>Add a sale</div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(12, 1fr)",
            gap: 12,
            alignItems: "end",
          }}
        >
          {/* Category */}
          <div style={{ gridColumn: "span 3" }}>
            <label style={{ fontSize: 12, color: "#666" }}>Category</label>
            <select
              value={categoryId}
              onChange={(e) => {
                setCategoryId(e.target.value);
                setItemId("");
              }}
              style={{ width: "100%", padding: 10, borderRadius: 10, border: "1px solid #ddd" }}
            >
              <option value="">Select category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* Item */}
          <div style={{ gridColumn: "span 3" }}>
            <label style={{ fontSize: 12, color: "#666" }}>Item</label>
            <select
              value={itemId}
              onChange={(e) => setItemId(e.target.value)}
              disabled={!categoryId}
              style={{ width: "100%", padding: 10, borderRadius: 10, border: "1px solid #ddd" }}
            >
              <option value="">{categoryId ? "Select item" : "Choose category first"}</option>
              {items
                .filter((i) => i.category_id === categoryId)
                .map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
            </select>
          </div>

          {/* Unit price */}
          <div style={{ gridColumn: "span 2" }}>
            <label style={{ fontSize: 12, color: "#666" }}>Unit price</label>
            <input
              type="number"
              value={unitPrice}
              onChange={(e) => setUnitPrice(+e.target.value)}
              style={{ width: "100%", padding: 10, borderRadius: 10, border: "1px solid #ddd" }}
            />
          </div>

          {/* Qty */}
          <div style={{ gridColumn: "span 2" }}>
            <label style={{ fontSize: 12, color: "#666" }}>Qty</label>
            <input
              type="number"
              min={1}
              step={1}
              value={qty}
              onChange={(e) => setQty(+e.target.value)}
              style={{ width: "100%", padding: 10, borderRadius: 10, border: "1px solid #ddd" }}
            />
          </div>

          {/* Amount */}
          <div style={{ gridColumn: "span 2" }}>
            <label style={{ fontSize: 12, color: "#666" }}>Amount</label>
            <input
              type="number"
              value={amount}
              readOnly
              style={{ width: "100%", padding: 10, borderRadius: 10, border: "1px solid #ddd", background: "#fafafa" }}
            />
          </div>

          {/* Salesperson */}
          <div style={{ gridColumn: "span 3" }}>
            <label style={{ fontSize: 12, color: "#666" }}>Salesperson</label>
            <input
              value={salesperson}
              onChange={(e) => setSalesperson(e.target.value)}
              placeholder="Name"
              style={{ width: "100%", padding: 10, borderRadius: 10, border: "1px solid #ddd" }}
            />
          </div>

          {/* Date */}
          <div style={{ gridColumn: "span 2" }}>
            <label style={{ fontSize: 12, color: "#666" }}>Date</label>
            <input
              type="date"
              value={saleDate}
              onChange={(e) => setSaleDate(e.target.value)}
              style={{ width: "100%", padding: 10, borderRadius: 10, border: "1px solid #ddd" }}
            />
          </div>

          {/* Notes */}
          <div style={{ gridColumn: "span 5" }}>
            <label style={{ fontSize: 12, color: "#666" }}>Notes</label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional"
              style={{ width: "100%", padding: 10, borderRadius: 10, border: "1px solid #ddd" }}
            />
          </div>

          {/* Buttons */}
          <div style={{ gridColumn: "span 12", display: "flex", gap: 8 }}>
            <button
              onClick={addSale}
              style={{
                padding: "10px 14px",
                borderRadius: 14,
                background: "#111",
                color: "#fff",
                border: "none",
                cursor: "pointer",
              }}
            >
              Add sale
            </button>
            <button
              onClick={exportCSV}
              style={{
                padding: "10px 14px",
                borderRadius: 14,
                background: "#fff",
                color: "#111",
                border: "1px solid #ddd",
                cursor: "pointer",
              }}
            >
              Export CSV
            </button>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div style={{ background: "#fff", border: "1px solid #eee", borderRadius: 16, padding: 16, marginBottom: 16 }}>
        <div style={{ fontWeight: 600, marginBottom: 8 }}>Filters</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(12, 1fr)", gap: 12 }}>
          <div style={{ gridColumn: "span 3" }}>
            <label style={{ fontSize: 12, color: "#666" }}>From</label>
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              style={{ width: "100%", padding: 10, borderRadius: 10, border: "1px solid #ddd" }}
            />
          </div>
          <div style={{ gridColumn: "span 3" }}>
            <label style={{ fontSize: 12, color: "#666" }}>To</label>
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              style={{ width: "100%", padding: 10, borderRadius: 10, border: "1px solid #ddd" }}
            />
          </div>
          <div style={{ gridColumn: "span 6", display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 16 }}>
            <div style={{ fontSize: 14, color: "#444" }}>
              Showing <b>{filteredSales.length}</b> sale(s)
            </div>
            <div style={{ fontSize: 14, color: "#444" }}>
              <b>Total:</b> {money(totals.totalSales)} &nbsp; | &nbsp; <b>Commission:</b>{" "}
              {money(totals.totalCommission)}
            </div>
          </div>
        </div>
      </div>

      {/* Sales table */}
      <div style={{ background: "#fff", border: "1px solid #eee", borderRadius: 16, padding: 16, overflowX: "auto" }}>
        <table style={{ width: "100%", fontSize: 14, borderCollapse: "collapse" }}>
          <thead style={{ color: "#666", textAlign: "left" }}>
            <tr>
              {["Date", "Salesperson", "Category", "Item", "Qty", "Unit", "Amount", "Commission", ""].map((h) => (
                <th key={h} style={{ padding: "8px 12px", borderBottom: "1px solid #eee" }}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
<tbody>
  {filteredSales.map((s) => {
    const itemName = items.find((i) => i.id === s.item_id)?.name || "—";
    const dateText =
      s.sale_date ? new Date(s.sale_date).toLocaleDateString() : "—";
    const qtyText = s.quantity ?? "—";
    const unitText = Number.isFinite(+s.unit_price) ? money(s.unit_price) : "—";
    const amtText = Number.isFinite(+s.amount) ? money(s.amount) : "—";
    const commText = Number.isFinite(+s.amount)
      ? money(Math.ceil(Number(s.amount) * COMMISSION_RATE))
      : "—";

    return (
      <tr key={s.id}>
        <td style={{ padding: "8px 12px", borderBottom: "1px solid #f3f3f3", color: "#111" }}>{dateText}</td>
        <td style={{ padding: "8px 12px", borderBottom: "1px solid #f3f3f3", color: "#111" }}>{s.salesperson || "—"}</td>
        <td style={{ padding: "8px 12px", borderBottom: "1px solid #f3f3f3", color: "#111" }}>{s.category || "—"}</td>
        <td style={{ padding: "8px 12px", borderBottom: "1px solid #f3f3f3", color: "#111" }}>{itemName}</td>
        <td style={{ padding: "8px 12px", borderBottom: "1px solid #f3f3f3", color: "#111" }}>{qtyText}</td>
        <td style={{ padding: "8px 12px", borderBottom: "1px solid #f3f3f3", color: "#111" }}>{unitText}</td>
        <td style={{ padding: "8px 12px", borderBottom: "1px solid #f3f3f3", color: "#111" }}>{amtText}</td>
        <td style={{ padding: "8px 12px", borderBottom: "1px solid #f3f3f3", color: "#111" }}>{commText}</td>
        <td style={{ padding: "8px 12px", borderBottom: "1px solid #f3f3f3" }}>
          <button
            onClick={() => deleteSale(s.id)}
            style={{
              color: "#c00",
              textDecoration: "underline",
              background: "none",
              border: "none",
              cursor: "pointer",
            }}
          >
            Delete
          </button>
        </td>
      </tr>
    );
  })}
  {filteredSales.length === 0 && (
    <tr>
      <td colSpan={9} style={{ padding: 24, color: "#666", textAlign: "center" }}>
        No sales yet.
      </td>
    </tr>
  )}
</tbody>
        </table>
      </div>
    </div>
  );
}

function titleCase(s = "") {
  return s
    .split(" ")
    .filter(Boolean)
    .map((w) => w[0]?.toUpperCase() + w.slice(1))
    .join(" ");
}
