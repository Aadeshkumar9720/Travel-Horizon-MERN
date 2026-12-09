
import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";

const base =
  import.meta.env.VITE_API_URL ||
  "http://localhost:5001/api";

const fields = [
  "name",
  "dob",
  "gender",
  "phone",
  "email",
  "emergency",
  "idType",
];

const fieldLabels = {
  name: "Full name",
  dob: "Date of birth",
  gender: "Gender",
  phone: "Phone number",
  email: "Email address",
  emergency: "Emergency contact",
  idType: "Identity proof type",
};

const tourImage = (tour) => {
  const text = (
    tour.name + " " + tour.destination
  ).toLowerCase();

  const image = (id) =>
    `https://images.unsplash.com/${id}?w=800&q=80&fit=crop`;

  if (/rishikesh|uttarakhand/.test(text)) {
    return image(
      "photo-1544735716-392fe2489ffa"
    );
  }

  if (/rajasthan|jaipur|royal/.test(text)) {
    return image(
      "photo-1599661046289-e31897846e41"
    );
  }

  if (/mountain|manali|himachal/.test(text)) {
    return image(
      "photo-1464822759023-fed622ff2c3b"
    );
  }

  if (/coastal|goa|beach/.test(text)) {
    return image(
      "photo-1507525428034-b723cf961d3e"
    );
  }

  if (/backwater|kerala/.test(text)) {
    return image(
      "photo-1602216056096-3b40cc0c9944"
    );
  }

  return image(
    "photo-1476514525535-07fb3b4ae5f1"
  );
};

const money = (value) =>
  Number(value).toLocaleString("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  });

const toLocalDateTime = (value) => {
  const date = new Date(value);
  date.setMinutes(
    date.getMinutes() - date.getTimezoneOffset()
  );
  return date.toISOString().slice(0, 16);
};

function ForgotPassword({ api, onBack }) {
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [resendAt, setResendAt] = useState(0);

  const sendOtp = async (e) => {
    e?.preventDefault();

    if (busy) return;

    if (Date.now() < resendAt) {
      setError("Please wait 60 seconds before resending.");
      return;
    }

    setBusy(true);
    setError("");
    setMessage("");

    try {
      const result = await api("/forgot-password", {
        email: email.trim().toLowerCase(),
      });

      setMessage(result.message);
      setResendAt(Date.now() + 60000);
      setStep(2);
      setOtp("");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const resetPassword = async (e) => {
    e.preventDefault();

    if (busy) return;

    setError("");
    setMessage("");

    if (!/^\d{6}$/.test(otp)) {
      setError("Enter a valid six-digit OTP.");
      return;
    }

    if (password.length < 8) {
      setError("Password must contain at least 8 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setBusy(true);

    try {
      const result = await api("/reset-password", {
        email: email.trim().toLowerCase(),
        otp,
        password,
        confirmPassword,
      });

      setMessage(result.message);
      setPassword("");
      setConfirmPassword("");
      setOtp("");
      setStep(3);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="auth-card password-recovery">
      <div className="recovery-icon">
        {step === 3 ? "✓" : "🔐"}
      </div>

      <h2>
        {step === 1
          ? "Forgot Password?"
          : step === 2
            ? "Reset Password"
            : "Password Reset Successful"}
      </h2>

      <p className="recovery-description">
        {step === 1
          ? "Enter your registered email to recover your account."
          : step === 2
            ? "Enter your verification code and choose a new password."
            : "You can now sign in using your new password."}
      </p>

      {error && (
        <div className="recovery-error" role="alert">
          {error}
        </div>
      )}

      {message && (
        <div className="recovery-success" role="status">
          {message}
        </div>
      )}

      {step === 1 && (
        <form onSubmit={sendOtp}>
          <label>
            Registered Email Address
            <input
              type="email"
              placeholder="Enter your email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
            />
          </label>

          <button type="submit" disabled={busy}>
            {busy ? "Sending OTP..." : "Send Verification Code"}
          </button>
        </form>
      )}

      {step === 2 && (
        <form onSubmit={resetPassword}>
          <label>
            Registered Email
            <input type="email" value={email} readOnly />
          </label>

          <label>
            Verification Code
            <input
              className="otp-input"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="000000"
              maxLength={6}
              value={otp}
              onChange={(e) =>
                setOtp(
                  e.target.value.replace(/\D/g, "").slice(0, 6)
                )
              }
              required
            />
          </label>

          <small>OTP is valid for 5 minutes.</small>

          <label>
            New Password
            <input
              type={showPassword ? "text" : "password"}
              placeholder="Minimum 8 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              minLength={8}
              required
            />
          </label>

          <label>
            Confirm Password
            <input
              type={showPassword ? "text" : "password"}
              placeholder="Re-enter your password"
              value={confirmPassword}
              onChange={(e) =>
                setConfirmPassword(e.target.value)
              }
              autoComplete="new-password"
              required
            />
          </label>

          <label className="show-password">
            <input
              type="checkbox"
              checked={showPassword}
              onChange={(e) =>
                setShowPassword(e.target.checked)
              }
            />
            Show passwords
          </label>

          <button type="submit" disabled={busy}>
            {busy ? "Resetting Password..." : "Reset Password"}
          </button>

          <button
            type="button"
            className="recovery-link"
            disabled={busy}
            onClick={sendOtp}
          >
            Resend Verification Code
          </button>
        </form>
      )}

      <button
        type="button"
        className="recovery-link"
        disabled={busy}
        onClick={onBack}
      >
        {step === 3 ? "Continue to Login" : "← Back to Login"}
      </button>
    </section>
  );
}
function formatCountdown(milliseconds) {
  const totalSeconds = Math.max(
    0,
    Math.ceil(milliseconds / 1000)
  );

  const hours = Math.floor(totalSeconds / 3600);

  const minutes = Math.floor(
    (totalSeconds % 3600) / 60
  );

  const seconds = totalSeconds % 60;

  return [hours, minutes, seconds]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
}

function App() {
  const [now, setNow] = useState(Date.now());

useEffect(() => {
  const timer = setInterval(() => {
    setNow(Date.now());
  }, 1000);

  return () => clearInterval(timer);
}, []);
  const [session, S] = useState(() => {
    try {
      return JSON.parse(
        sessionStorage.getItem("session") || "null"
      );
    } catch {
      return null;
    }
  });

  const [tours, T] = useState([]);
  const [bookings, B] = useState([]);
  const [selected, Q] = useState(null);
  const [count, C] = useState(1);
  const [mode, M] = useState("login");
  const [forgotPassword, setForgotPassword] = useState(false);
  const [msg, E] = useState("");
  const [editingTour, setEditingTour] = useState(null);

  const [reconciliation, setReconciliation] = useState([]);
  const [inspectionResults, setInspectionResults] = useState({});
  const [inspecting, setInspecting] = useState(null);
  const [reconciliationLoading, setReconciliationLoading] =
    useState(false);

  const [paying, setPaying] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const [reserving, setReserving] = useState(false);
  const [receipt, setReceipt] = useState(null);

  const paymentLock = useRef(false);
  const reservationLock = useRef(false);
  const inspectionLock = useRef(false);
  const cancellationLock = useRef(false);

  const isAdmin = session?.role === "admin";

  async function api(p, body, method) {
    const r = await fetch(base + p, {
      method:
        method ||
        (body === undefined ? "GET" : "POST"),

      headers: {
        ...(session
          ? { Authorization: "Bearer " + session.token }
          : {}),

        ...(body instanceof FormData
          ? {}
          : { "Content-Type": "application/json" }),
      },

      body:
        body === undefined
          ? undefined
          : body instanceof FormData
            ? body
            : JSON.stringify(body),
    });

    const raw = await r.text();

    let data;

    try {
      data = JSON.parse(raw);
    } catch {
      data = { error: raw || "Unexpected server response" };
    }

    if (!r.ok) {
      throw new Error(
        data.error || `Request failed (${r.status})`
      );
    }

    return data;
  }

  const run = (f) => async (e) => {
    e?.preventDefault?.();

    try {
      E("");
      await f(e);
    } catch (error) {
      E(error.message);
    }
  };

  const refresh = async () => {
    await Promise.all([
      api("/bookings").then(B),
      api("/tours").then(T),
    ]);
  };

  const loadReconciliation = async () => {
    if (!isAdmin) return;

    setReconciliationLoading(true);

    try {
      const data = await api("/admin/reconciliation");
      setReconciliation(data.bookings || []);
    } finally {
      setReconciliationLoading(false);
    }
  };

  const inspectBooking = async (id) => {
    if (inspectionLock.current) return;

    inspectionLock.current = true;
    setInspecting(id);

    try {
      const result = await api(
        `/admin/reconciliation/${id}/inspect`,
        {}
      );

      setInspectionResults((previous) => ({
        ...previous,
        [id]: result.inspection,
      }));

      await loadReconciliation();

      E("Payment inspection completed. Review the result below.");
    } finally {
      inspectionLock.current = false;
      setInspecting(null);
    }
  };

  const currentTour = selected
    ? tours.find((t) => t._id === selected._id)
    : null;

  const maxTravelers =
    currentTour && !currentTour.bookingClosed
      ? Math.max(
          0,
          Math.min(10, currentTour.availableSeats || 0)
        )
      : 0;

  useEffect(() => {
    if (selected) {
      C((n) =>
        Math.max(1, Math.min(n, maxTravelers))
      );
    }
  }, [selected, maxTravelers]);

  useEffect(() => {
    let active = true;
    let busy = false;

    const timer = setInterval(async () => {
      if (busy) return;

      busy = true;

      try {
        const latest = await api("/tours");

        if (active) T(latest);

        if (session) {
          const latestBookings = await api("/bookings");

          if (active) B(latestBookings);
        }
      } catch (error) {
        console.warn(
          "Background refresh failed:",
          error.message
        );
      } finally {
        busy = false;
      }
    }, 15000);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [session]);

  useEffect(() => {
    api("/tours")
      .then(T)
      .catch((error) => E(error.message));

    if (session) {
      refresh().catch((error) => E(error.message));
    }

    if (isAdmin) {
      loadReconciliation().catch((error) =>
        E(error.message)
      );
    }
  }, [session]);

  const bookingStatus = (booking) => {

if (
  booking.status === "cancelled" &&
  booking.refundStatus === "processed"
) {
  return "Cancelled & Refunded";
}

if (
  ["failed", "review_required"].includes(
    booking.refundStatus
  )
) {
  return "Refund Requires Review";
}

if (booking.refundStatus === "pending") {
  return "Refund Pending";
}

if (booking.refundStatus === "processing") {
  return "Cancellation Processing";
}

    if (booking.reconciliationRequired) {
      return "Reconciliation required";
    }

    if (booking.orderClaimed) {
      return "Payment processing";
    }

    if (booking.status === "paid") {
      return "Confirmed";
    }

    if (booking.status === "cancelled") {
      return "Cancelled";
    }

    if (
      booking.status === "pending" &&
      new Date(booking.expires) <= new Date()
    ) {
      return "Expired";
    }

    return "Awaiting payment";
  };

  const statusColor = (booking) => {
    const status = bookingStatus(booking);

    if (
  status === "Confirmed" ||
  status === "Cancelled & Refunded"
) return "#15803d";

    if (
      status === "Cancelled" ||
      status === "Expired"
    ) {
      return "#dc2626";
    }

    return "#b45309";
  };

  const startPayment = async (booking) => {
    if (paymentLock.current) return;

    if (
      booking.status !== "pending" ||
      booking.orderClaimed ||
      booking.reconciliationRequired ||
      new Date(booking.expires) <= new Date()
    ) {
      throw new Error(
        "This booking is currently unavailable for payment."
      );
    }

    if (typeof window.Razorpay !== "function") {
      throw new Error(
        "Payment gateway unavailable. Refresh the page."
      );
    }

    paymentLock.current = true;
    setPaying(booking._id);

    let verificationStarted = false;

    const finish = () => {
      paymentLock.current = false;
      setPaying(null);
    };

    try {
      const { order, key } = await api(
        `/bookings/${booking._id}/order`,
        {}
      );

      const checkout = new window.Razorpay({
        key,

        order_id: order.id,

        amount: order.amount,

        currency: "INR",

        name: "Travel Horizon",

        description:
          tours.find((t) => t._id === booking.tour)
            ?.name || "Tour booking",

        theme: {
          color: "#0f766e",
        },

        handler: async (response) => {
          verificationStarted = true;

          try {
            await api(
              `/bookings/${booking._id}/verify`,
              response
            );

            E("Payment successful! Your booking is confirmed.");

            await refresh();
          } catch (error) {
            E(
              "Payment verification could not be confirmed. " +
              "Do not pay again until the booking is checked. " +
              error.message
            );

            try {
              await refresh();
            } catch {
              // Preserve verification warning.
            }
          } finally {
            finish();
          }
        },

        modal: {
          ondismiss: async () => {
            if (verificationStarted) return;

            try {
              await refresh();

              E(
                "Checkout closed. Check your booking status " +
                "before retrying payment."
              );
            } catch (error) {
              E(error.message);
            } finally {
              finish();
            }
          },
        },
      });

      checkout.on("payment.failed", () => {
        E(
          "Payment attempt failed. You may retry through " +
          "Razorpay or close checkout and check your booking."
        );
      });

      checkout.open();
    } catch (error) {
      finish();

      try {
        await refresh();
      } catch {
        // Preserve original error.
      }

      throw error;
    }
  };

 
const cancelBooking = async (booking) => {
  if (cancellationLock.current) return;

  cancellationLock.current = true;
  setCancelling(booking._id);

  try {
    let data = {};

    if (booking.status === "paid") {
      const quote = await api(
        `/bookings/${booking._id}/cancellation-quote`
      );

      const confirmed = window.confirm(
        "CANCELLATION & REFUND SUMMARY\n\n" +
        `Package: ${quote.tourName}\n` +
        `Booking amount: ${money(quote.bookingAmount)}\n` +
        `Refund percentage: ${quote.refundPercentage}%\n` +
        `Cancellation charges: ${money(quote.cancellationCharge)}\n` +
        `Refund amount: ${money(quote.refundAmount)}\n\n` +
        "Do you want to confirm cancellation?"
      );

      if (!confirmed) return;

      data = {
        confirm: true,
        expectedRefundPaise: quote.refundPaise,
        reason: "Booking cancellation requested",
      };
    } else {
      if (!window.confirm("Cancel this reservation?")) {
        return;
      }
    }

    const result = await api(
      `/bookings/${booking._id}/cancel`,
      data
    );

    setReceipt(null);

    if (result.refundStatus === "processed") {
      E(
        "Booking cancelled successfully. Refund processed: " +
        money(result.refundAmount)
      );
    } else if (result.refundStatus === "pending") {
      E("Refund initiated. Check refund status for updates.");
    } else if (result.status === "cancelled") {
      E("Booking cancelled successfully.");
    } else {
      E("Cancellation requires further review.");
    }

  } catch (error) {
    E(error.message);
  } finally {
    try {
      await refresh();
    } catch {
      // Preserve the original message.
    }

    cancellationLock.current = false;
    setCancelling(null);
  }
};

const syncRefund = async (booking) => {
  if (cancellationLock.current) return;

  cancellationLock.current = true;
  setCancelling(booking._id);

  try {
    const result = await api(
      `/bookings/${booking._id}/refund-status`,
      {}
    );

    setReceipt(null);

    if (result.refundStatus === "processed") {
      E(
        "Refund processed successfully: " +
        money(result.refundAmount)
      );
    } else {
      E("Refund status: " + result.refundStatus);
    }
  } finally {
    try {
      await refresh();
    } finally {
      cancellationLock.current = false;
      setCancelling(null);
    }
  }
};


  const logout = () => {

    if (
      paymentLock.current ||
      reservationLock.current ||
      cancellationLock.current ||
      inspectionLock.current
    ) {
      E("Please wait for the current operation to finish.");
      return;
    }

    S(null);
    B([]);
    Q(null);
    C(1);
    E("");
    setEditingTour(null);
    setReconciliation([]);
    setInspectionResults({});
    setReceipt(null);

    sessionStorage.removeItem("session");
  };

  return (
    <>
      <header>
        <strong>Travel Horizon</strong>

        <span>
          Explore India · Book your next adventure
        </span>

        {session && (
          <>
            <span>
              {isAdmin ? "Administrator" : "Traveler"}
            </span>

            <button onClick={logout}>
              Logout
            </button>
          </>
        )}
      </header>

      <main>

{!isAdmin && (
  <>
    <section className="hero">
      <div className="hero-content">
        <span className="hero-tag">
          Discover Incredible India
        </span>

        <h1>
          Explore Beyond
          <br />
          The Ordinary.
        </h1>

        <p>
          Discover breathtaking destinations,
          carefully planned journeys and
          unforgettable experiences with
          Travel Horizon.
        </p>

        <button
          onClick={() =>
            document
              .getElementById("destinations")
              ?.scrollIntoView({
                behavior: "smooth",
              })
          }
        >
          Explore Destinations →
        </button>
      </div>
    </section>

    <div className="trust-bar">
      <div className="trust-item">
        <span>🗺️</span>
        <strong>Curated Tours</strong>
        <small>Explore amazing destinations</small>
      </div>

      <div className="trust-item">
        <span>🔒</span>
        <strong>Online Payments</strong>
        <small>Razorpay test integration</small>
      </div>

      <div className="trust-item">
        <span>🎫</span>
        <strong>Easy Booking</strong>
        <small>Instant online reservations</small>
      </div>

      <div className="trust-item">
        <span>👥</span>
        <strong>Group Travel</strong>
        <small>Book multiple travelers</small>
      </div>
    </div>
  </>
)}

        {msg && (
          <p className="notice" role="status">
            {msg}
          </p>
        )}

        {/* ================= AUTHENTICATION ================= */}

{/* ================= AUTHENTICATION ================= */}

{!session && forgotPassword && (
  <ForgotPassword
    api={api}
    onBack={() => {
      setForgotPassword(false);
      M("login");
      E("");
    }}
  />
)}

{!session && !forgotPassword && (
  <section className="auth-card">
    <h2>
      {mode === "login"
        ? "Sign in"
        : "Create account"}
    </h2>

    <form
      onSubmit={run(async (e) => {
        const data = await api(
          "/" + mode,
          Object.fromEntries(
            new FormData(e.target)
          )
        );

        S(data);

        sessionStorage.setItem(
          "session",
          JSON.stringify(data)
        );

        E("Signed in successfully.");
      })}
    >
      {mode === "register" && (
        <input
          name="name"
          placeholder="Full name"
          required
        />
      )}

      <input
        name="email"
        type="email"
        placeholder="Email"
        autoComplete="email"
        required
      />

      <input
        name="password"
        type="password"
        placeholder="Password"
        autoComplete={
          mode === "login"
            ? "current-password"
            : "new-password"
        }
        required
      />

      {mode === "login" && (
        <button
          type="button"
          className="forgot-password-link"
          onClick={() => {
            E("");
            setForgotPassword(true);
          }}
        >
          Forgot Password?
        </button>
      )}

      <button type="submit">
        {mode === "login"
          ? "Sign In"
          : "Create Account"}
      </button>
    </form>

    <button
      type="button"
      onClick={() => {
        E("");
        M(
          mode === "login"
            ? "register"
            : "login"
        );
      }}
    >
      {mode === "login"
        ? "Create account"
        : "Back to login"}
    </button>
  </section>
)}


        {/* ================= ADMIN OVERVIEW ================= */}

        {isAdmin && (
          <section>
            <h1>Administrator Dashboard</h1>

            <div className="grid">
              <article>
                <small>Total packages</small>
                <h2>{tours.length}</h2>
              </article>

              <article>
                <small>Total bookings</small>
                <h2>{bookings.length}</h2>
              </article>

              <article>
                <small>Confirmed bookings</small>
                <h2>
                  {
                    bookings.filter(
                      (b) => b.status === "paid"
                    ).length
                  }
                </h2>
              </article>

              <article>
                <small>Confirmed booking value</small>
                <h2>
                  {money(
                    bookings
                      .filter((b) => b.status === "paid")
                      .reduce(
                        (sum, b) => sum + Number(b.amount),
                        0
                      )
                  )}
                </h2>
              </article>

              <article>
                <small>Unresolved payment records</small>
                <h2 style={{ color: "#b45309" }}>
                  {reconciliation.length}
                </h2>
              </article>
            </div>
          </section>
        )}

        {/* ================= TOUR MANAGEMENT ================= */}

        {isAdmin && (
          <section id="tour-form">
            <h2>
              {editingTour
                ? "Edit Package"
                : "Add departure"}
            </h2>

            <form
              key={editingTour?._id || "new"}
              onSubmit={run(async (e) => {
                const form = e.target;

                const data = Object.fromEntries(
                  new FormData(form)
                );

                data.departure =
                  editingTour &&
                  data.departure ===
                    toLocalDateTime(editingTour.departure)
                    ? editingTour.departure
                    : new Date(
                        data.departure
                      ).toISOString();

                data.days = Number(data.days);
                data.price = Number(data.price);
                data.capacity = Number(data.capacity);

                if (editingTour) {
                  await api(
                    "/tours/" + editingTour._id,
                    data,
                    "PUT"
                  );
                } else {
                  await api("/tours", data);
                }

                T(await api("/tours"));

                E(
                  editingTour
                    ? "Package updated successfully"
                    : "Package added successfully"
                );

                setEditingTour(null);
                form.reset();
              })}
            >
              {[
                "name",
                "destination",
                "description",
                "days",
                "price",
                "capacity",
                "departure",
              ].map((k) => (
                <label key={k}>
                  {k}

                  <input
                    name={k}
                    type={
                      k === "departure"
                        ? "datetime-local"
                        : [
                            "days",
                            "price",
                            "capacity",
                          ].includes(k)
                          ? "number"
                          : "text"
                    }
                    min={
                      ["days", "capacity"].includes(k)
                        ? 1
                        : k === "price"
                          ? 0.01
                          : undefined
                    }
                    step={
                      k === "price"
                        ? "0.01"
                        : ["days", "capacity"].includes(k)
                          ? "1"
                          : undefined
                    }
                    defaultValue={
                      editingTour
                        ? k === "departure"
                          ? toLocalDateTime(editingTour[k])
                          : editingTour[k]
                        : ""
                    }
                    required
                  />
                </label>
              ))}

              <button type="submit">
                {editingTour
                  ? "Save Changes"
                  : "Add tour"}
              </button>

              {editingTour && (
                <button
                  type="button"
                  onClick={() => setEditingTour(null)}
                >
                  Cancel Edit
                </button>
              )}
            </form>
          </section>
        )}

        {/* ================= TOUR PACKAGES ================= */}

        <h1 id="destinations">
  Discover your next destination
</h1>

        <div className="grid">
         
{tours.map((t) => (
  <article key={t._id} className="tour-card">

    <div className="tour-image">
      <img
        src={tourImage(t)}
        alt={t.destination}
        loading="lazy"
        onError={(e) => {
          e.currentTarget.style.display = "none";
        }}
      />

      <span className="tour-duration">
        {t.days} Days
      </span>
    </div>

    <div className="tour-content">

              <small>{t.destination}</small>

              <h2>{t.name}</h2>

              <p>{t.description}</p>

              <p>
                {t.days} days ·{" "}
                {new Date(t.departure).toLocaleString()}
              </p>

              <h3>{money(t.price)} / person</h3>

              {!isAdmin && (
                <button
                  disabled={
                    t.soldOut || t.bookingClosed
                  }
                  onClick={() => {
                    if (session) {
                      C(1);
                      Q(t);
                      E("");
                    } else {
                      E("Sign in to book");
                    }
                  }}
                >
                  {t.soldOut
                    ? "Sold Out"
                    : t.bookingClosed
                      ? "Booking Closed"
                      : "Book now"}
                </button>
              )}

              <div style={{ margin: "12px 0" }}>
                <strong
                  style={{
                    color:
                      t.availableSeats === 0
                        ? "#dc2626"
                        : t.availableSeats <= 5
                          ? "#ea580c"
                          : "#15803d",
                  }}
                >
                  {t.availableSeats === 0
                    ? "Sold Out"
                    : `${t.availableSeats} of ${t.capacity} seats available`}
                </strong>

                <div
                  style={{
                    height: "8px",
                    background: "#e5e7eb",
                    borderRadius: "8px",
                    marginTop: "8px",
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      width: `${
                        t.capacity > 0
                          ? (t.availableSeats / t.capacity) *
                            100
                          : 0
                      }%`,
                      height: "100%",
                      background:
                        t.availableSeats <= 5
                          ? "#ea580c"
                          : "#15803d",
                    }}
                  />
                </div>
              </div>

              {isAdmin && (
                <>
                  <button
                    onClick={() => {
                      setEditingTour(t);

                      document
                        .getElementById("tour-form")
                        ?.scrollIntoView({
                          behavior: "smooth",
                        });
                    }}
                  >
                    Edit Package
                  </button>

                  <button
                    style={{
                      background: "#dc2626",
                      color: "white",
                      marginTop: "8px",
                    }}
                    onClick={run(async () => {
                      if (
                        !window.confirm(
                          `Delete "${t.name}"?`
                        )
                      ) {
                        return;
                      }

                      await api(
                        "/tours/" + t._id,
                        undefined,
                        "DELETE"
                      );

                      T(await api("/tours"));

                      E("Package deleted successfully");
                    })}
                  >
                    Delete Package
                  </button>
                </>
              )}
              </div>
            </article>
          ))}
        </div>

        {/* ================= BOOKING FORM ================= */}

        {selected && session && !isAdmin && (
          <section>
            <h2>Book {selected.name}</h2>

            <p>
              {maxTravelers > 0
                ? `${currentTour.availableSeats} seats available`
                : "Booking currently unavailable"}
            </p>

            <label>
              Number of travelers

              <input
                type="number"
                min="1"
                max={Math.max(1, maxTravelers)}
                step="1"
                disabled={
                  maxTravelers === 0 || reserving
                }
                value={count}
                onChange={(e) =>
                  C(
                    Math.max(
                      1,
                      Math.min(
                        maxTravelers,
                        Math.trunc(
                          Number(e.target.value)
                        ) || 1
                      )
                    )
                  )
                }
              />
            </label>

            <form
              onSubmit={run(async (e) => {
                if (reservationLock.current) return;

                reservationLock.current = true;
                setReserving(true);

                const raw = new FormData(e.target);

                try {
                  const latest = await api("/tours");

                  T(latest);

                  const fresh = latest.find(
                    (t) => t._id === selected._id
                  );

                  if (
                    !fresh ||
                    fresh.bookingClosed ||
                    fresh.soldOut ||
                    count >
                      Math.min(10, fresh.availableSeats)
                  ) {
                    throw new Error(
                      "Not enough seats or booking closed."
                    );
                  }

                  if (
                    fresh.price !== currentTour?.price
                  ) {
                    throw new Error(
                      "Price changed. Review the updated total."
                    );
                  }

                  const data = new FormData();

                  data.append("tour", selected._id);

                  data.append(
                    "travelers",
                    JSON.stringify(
                      Array.from(
                        { length: count },
                        (_, i) =>
                          Object.fromEntries(
                            fields.map((k) => [
                              k,
                              raw.get(k + i),
                            ])
                          )
                      )
                    )
                  );

                  for (let i = 0; i < count; i++) {
                    const file = raw.get("doc" + i);

                    if (
                      !file ||
                      !file.size ||
                      file.size > 5 * 1024 * 1024
                    ) {
                      throw new Error(
                        `Traveler ${i + 1}: upload a valid document under 5 MB.`
                      );
                    }

                    data.append("documents", file);
                  }

                  await api("/bookings", data);

                  Q(null);

                  E(
                    "Reservation created. Complete payment from My bookings."
                  );

                  await refresh();
                } finally {
                  reservationLock.current = false;
                  setReserving(false);
                }
              })}
            >
              {Array.from(
                { length: count },
                (_, i) => (
                  <fieldset key={i}>
                    <legend>
                      Traveler {i + 1}
                    </legend>

                    {fields.map((k) => (
                      <label key={k}>
                        {fieldLabels[k]}

                        {k === "idType" ? (
                          <select name={k + i}>
                            {[
                              "Aadhaar (masked)",
                              "Passport",
                              "Voter ID",
                              "Driving Licence",
                              "PAN",
                            ].map((x) => (
                              <option key={x}>
                                {x}
                              </option>
                            ))}
                          </select>
                        ) : k === "gender" ? (
                          <select
                            name={k + i}
                            required
                          >
                            <option value="">
                              Select gender
                            </option>
                            <option>Male</option>
                            <option>Female</option>
                            <option>Other</option>
                            <option>
                              Prefer not to say
                            </option>
                          </select>
                        ) : (
                          <input
                            name={k + i}
                            type={
                              k === "dob"
                                ? "date"
                                : k === "email"
                                  ? "email"
                                  : ["phone", "emergency"].includes(k)
                                    ? "tel"
                                    : "text"
                            }
                            required
                          />
                        )}
                      </label>
                    ))}

                    <label>
                      Identity document (max 5 MB)

                      <input
                        name={"doc" + i}
                        type="file"
                        accept=".jpg,.jpeg,.png,.pdf"
                        required
                      />
                    </label>
                  </fieldset>
                )
              )}

              <h3>
                Total:{" "}
                {money(
                  (currentTour?.price ??
                    selected.price) * count
                )}
              </h3>

              <button
                disabled={
                  reserving ||
                  maxTravelers === 0 ||
                  count > maxTravelers
                }
              >
                {reserving
                  ? "Creating reservation..."
                  : "Reserve booking"}
              </button>

              <button
                type="button"
                disabled={reserving}
                onClick={() => Q(null)}
              >
                Close
              </button>
            </form>
          </section>
        )}

        {/* ================= BOOKING MANAGEMENT ================= */}

        {session && (
          <section>
            <h2>
              {isAdmin
                ? "All bookings"
                : "My bookings"}
            </h2>

            <button onClick={run(refresh)}>
              Refresh bookings
            </button>

            {bookings.length === 0 && (
              <p>No bookings available.</p>
            )}

            {bookings.map((b) => {
              const locked =
                b.orderClaimed ||
                b.reconciliationRequired;

             const remainingMs = Math.max(
  0,
  new Date(b.expires).getTime() - now
);

const expired = remainingMs <= 0;

              const canPay =
                !isAdmin &&
                b.status === "pending" &&
                !expired &&
                !locked;

            
const departure = tours.find(
  (t) => t._id === b.tour
)?.departure;

const canCancel =
  !locked &&
  !b.refundClaimed &&
  !b.cancellationRequestedAt &&
  (
    (
      b.status === "pending" &&
      !b.order
    ) ||
    (
      b.status === "paid" &&
      departure &&
      new Date(departure) > new Date()
    )
  );

              return (
                <article key={b._id}>
                  <h3>
                    {tours.find(
                      (t) => t._id === b.tour
                    )?.name || "Tour booking"}
                  </h3>

                  <small>
                    Booking ID: {b._id}
                  </small>

                  <p>
                    {b.travelers?.length || 0} travelers
                    · {money(b.amount)}
                  </p>

                  <p>
                    Status:{" "}
                    <strong
                      style={{
                        color: statusColor(b),
                      }}
                    >
                      {bookingStatus(b)}
                    </strong>
                  </p>

                  {!isAdmin &&
  b.status === "pending" &&
  !locked &&
  !expired && (
    <div
      className={`payment-countdown ${
        remainingMs <= 300000 ? "urgent" : ""
      }`}
    >
      <p className="countdown-label">
        Time remaining to complete payment
      </p>

      <div className="countdown-time">
        {formatCountdown(remainingMs)}
      </div>

      <div className="countdown-track">
        <div
          className="countdown-progress"
          style={{
            width: `${Math.min(
              100,
              (remainingMs / 3600000) * 100
            )}%`,
          }}
        />
      </div>

      <small>
        Complete your payment before the
        reservation expires.
      </small>

      <small>
        Expires at:{" "}
        {new Date(b.expires).toLocaleString()}
      </small>
    </div>
  )}

{!isAdmin &&
  b.status === "pending" &&
  !locked &&
  expired && (
    <div className="payment-expired">
      Payment deadline expired.
      Please create a new booking.
    </div>
  )}
                  {locked && (
                    <p
                      style={{
                        color: "#b45309",
                      }}
                    >
                      Payment outcome is being reviewed.
                      Do not initiate another payment.
                    </p>
                  )}

{b.cancellationRequestedAt && (
  <div className="refund-details">
    <h3>Cancellation & Refund Details</h3>

    <p>
      Refund percentage: {b.refundPercentage}%
    </p>

    <p>
      Cancellation charges:{" "}
      {money(b.cancellationCharge)}
    </p>

    <p>
      Refund amount:{" "}
      <strong>{money(b.refundAmount)}</strong>
    </p>

    <p>
      Refund status:{" "}
      <strong>
        {b.refundStatus
          ?.replaceAll("_", " ")
          .toUpperCase()}
      </strong>
    </p>

    {b.refundId && (
      <p>Refund ID: {b.refundId}</p>
    )}

    {b.refundProcessedAt && (
      <p>
        Processed on:{" "}
        {new Date(
          b.refundProcessedAt
        ).toLocaleString()}
      </p>
    )}

    {b.refundError && (
      <p style={{ color: "#b45309" }}>
        {b.refundError}
      </p>
    )}

    {b.refundId &&
      b.status !== "cancelled" && (
        <button
          disabled={cancelling !== null}
          onClick={run(() => syncRefund(b))}
        >
          Check Refund Status
        </button>
      )}
  </div>
)}

                  {canPay && (
                    <button
                      disabled={
                        paying !== null ||
                        cancelling !== null
                      }
                      onClick={run(() =>
                        startPayment(b)
                      )}
                    >
                      {paying === b._id
                        ? "Processing..."
                        : b.order
                          ? "Retry payment"
                          : "Pay now"}
                    </button>
                  )}

                  {canCancel && (
                    <button
                      disabled={
                        cancelling !== null ||
                        paying !== null
                      }
                      onClick={run(() =>
                        cancelBooking(b)
                      )}
                    >
                      {cancelling === b._id
                        ? "Cancelling..."
                        : "Cancel booking"}
                    </button>
                  )}

                  {b.status === "paid" &&
  !b.reconciliationRequired &&
  !b.cancellationRequestedAt &&
  !b.refundClaimed && (
                      <button
                        onClick={() => {
                          setReceipt(b);

                          setTimeout(() => {
                            document
                              .getElementById(
                                "booking-receipt"
                              )
                              ?.scrollIntoView({
                                behavior: "smooth",
                              });
                          }, 100);
                        }}
                      >
                        View booking receipt
                      </button>
                    )}
                </article>
              );
            })}
          </section>
        )}

        {/* ================= BOOKING RECEIPT ================= */}

        {session && receipt && (
          <section id="booking-receipt">
            <h2>Travel Horizon</h2>

            <h3>Booking Confirmation</h3>

            <p>Razorpay test-mode receipt</p>

            <hr />

            <p>
              Booking ID: {receipt._id}
            </p>

            <p>
              Package:{" "}
              {tours.find(
                (t) => t._id === receipt.tour
              )?.name || "Tour booking"}
            </p>

            <p>
              Booking date:{" "}
              {new Date(
                receipt.createdAt
              ).toLocaleString()}
            </p>

            <p>
              Travelers:{" "}
              {receipt.travelers?.length || 0}
            </p>

            {receipt.travelers?.map((traveler, i) => (
              <p key={i}>
                Traveler {i + 1}: {traveler.name}
              </p>
            ))}

            <p>
              Payment ID: {receipt.payment}
            </p>

            <h3>
              Amount paid: {money(receipt.amount)}
            </h3>

            <p style={{ color: "#15803d" }}>
              Payment confirmed
            </p>

            <style>{`
              @media print {
                body * {
                  visibility: hidden;
                }

                #booking-receipt,
                #booking-receipt * {
                  visibility: visible;
                }

                #booking-receipt {
                  position: absolute;
                  left: 0;
                  top: 0;
                  width: 95%;
                  background: white;
                  color: black;
                }

                #booking-receipt button {
                  display: none !important;
                }
              }
            `}</style>

            <button onClick={() => window.print()}>
              Print / Save as PDF
            </button>

            <button onClick={() => setReceipt(null)}>
              Close receipt
            </button>
          </section>
        )}

        {/* ================= ADMIN RECONCILIATION ================= */}

        {isAdmin && (
          <section>
            <h2>Payment Reconciliation</h2>

            <p>
              Inspect unresolved Razorpay payment orders
              without creating duplicate orders.
            </p>

            <button
              disabled={reconciliationLoading}
              onClick={run(loadReconciliation)}
            >
              {reconciliationLoading
                ? "Loading..."
                : "Refresh unresolved bookings"}
            </button>

            <h3>
              Unresolved bookings:{" "}
              {reconciliation.length}
            </h3>

            {!reconciliationLoading &&
              reconciliation.length === 0 && (
                <p>
                  No unresolved payment records found.
                </p>
              )}

            {reconciliation.map((b) => {
              const result =
                inspectionResults[b._id];

              return (
                <article key={b._id}>
                  <h3>
                    {tours.find(
                      (t) => t._id === b.tour
                    )?.name || "Unresolved booking"}
                  </h3>

                  <p>
                    Booking ID: {b._id}
                  </p>

                  <p>
                    Amount: {money(b.amount)}
                  </p>

                  <p>
                    Booking status: {b.status}
                  </p>

                  <p>
                    Reservation:{" "}
                    {b.expired ? "Expired" : "Active"}
                  </p>

                  <p>
                    Order claim:{" "}
                    {b.orderClaimed
                      ? "Locked"
                      : "Released"}
                  </p>

                  <p
                    style={{
                      color: "#b45309",
                    }}
                  >
                    {b.reconciliationRequired
                      ? "Reconciliation required"
                      : "Order processing"}
                  </p>

                  {b.lastOrderError && (
                    <p>
                      Reason: {b.lastOrderError}
                    </p>
                  )}

                  {b.order && (
                    <p>
                      Razorpay order: {b.order}
                    </p>
                  )}

                  {b.lastReconciliationAt && (
                    <p>
                      Last inspected:{" "}
                      {new Date(
                        b.lastReconciliationAt
                      ).toLocaleString()}
                    </p>
                  )}

                  {b.reconciliationNote && (
                    <p>
                      Previous result:{" "}
                      {b.reconciliationNote}
                    </p>
                  )}

                  <button
                    disabled={
                      inspecting !== null ||
                      !b.reconciliationRequired
                    }
                    onClick={run(() =>
                      inspectBooking(b._id)
                    )}
                  >
                    {inspecting === b._id
                      ? "Inspecting Razorpay..."
                      : "Inspect payment"}
                  </button>

                  {result && (
                    <div
                      style={{
                        padding: "15px",
                        marginTop: "12px",
                        border: "1px solid #d1d5db",
                        borderRadius: "8px",
                        overflowWrap: "anywhere",
                      }}
                    >
                      <h3>Inspection result</h3>

                      <strong
                        style={{
                          color: "#b45309",
                        }}
                      >
                        {result.outcome.replaceAll(
                          "_",
                          " "
                        )}
                      </strong>

                      <p>{result.message}</p>

                      {result.orderCount !==
                        undefined && (
                        <p>
                          Matching orders:{" "}
                          {result.orderCount}
                        </p>
                      )}

                      {result.orderId && (
                        <p>
                          Order ID: {result.orderId}
                        </p>
                      )}

                      {result.orderIds?.map((id) => (
                        <p key={id}>
                          Order: {id}
                        </p>
                      ))}

                      {result.orderStatus && (
                        <p>
                          Order status:{" "}
                          {result.orderStatus}
                        </p>
                      )}

                      {result.capturedPaymentIds?.map(
                        (id) => (
                          <p key={id}>
                            Captured payment: {id}
                          </p>
                        )
                      )}

                      {result.paymentStatuses && (
                        <p>
                          Payment statuses:{" "}
                          {result.paymentStatuses.join(
                            ", "
                          ) || "None"}
                        </p>
                      )}

                      <p>
                        Automatic unlocking: Disabled
                      </p>
                    </div>
                  )}
                </article>
              );
            })}
          </section>
        )}
      </main>

      <footer
        style={{
          padding: "24px",
          textAlign: "center",
        }}
      >
        <strong>Travel Horizon</strong>

        <p>
          Explore destinations. Create memories.
        </p>

        <small>
          © {new Date().getFullYear()} Travel Horizon
        </small>
      </footer>
    </>
  );
}

createRoot(
  document.getElementById("root")
).render(<App />);
