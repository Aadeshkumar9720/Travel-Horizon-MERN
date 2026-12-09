
import "dotenv/config";
import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import multer from "multer";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import Razorpay from "razorpay";

import { User, Tour, Booking } from "./models.js";
import nodemailer from "nodemailer";
/* =====================================================
   SERVER CONFIGURATION
===================================================== */

if (
  !process.env.JWT_SECRET ||
  process.env.JWT_SECRET.startsWith("replace-")
) {
  throw new Error("Set JWT_SECRET");
}

await mongoose.connect(process.env.MONGO_URI);

const app = express();

app.use(
  cors({
    origin: process.env.CLIENT_URL,
  })
);

app.use(express.json());

/* =====================================================
   PRIVATE DOCUMENT STORAGE
===================================================== */

const dir = path.resolve("private-uploads");

fs.mkdirSync(dir, {
  recursive: true,
});

const upload = multer({
  dest: dir,

  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 10,
  },

  fileFilter: (r, f, cb) =>
    cb(
      null,
      [
        "image/jpeg",
        "image/png",
        "application/pdf",
      ].includes(f.mimetype)
    ),
});

/* =====================================================
   ASYNC ERROR HANDLER
===================================================== */

const wrap = (f) => (r, s, n) =>
  Promise.resolve()
    .then(() => f(r, s, n))
    .catch(n);

/* =====================================================
   AUTHENTICATION MIDDLEWARE
===================================================== */

const auth = wrap(async (r, s, n) => {
  try {
    const p = jwt.verify(
      r.headers.authorization?.split(" ")[1],
      process.env.JWT_SECRET
    );

    r.user = await User.findById(p.id);

    if (!r.user) {
      throw new Error("User not found");
    }

    n();
  } catch {
    return s.status(401).json({
      error: "Login required",
    });
  }
});

/* =====================================================
   ADMIN AUTHORIZATION
===================================================== */

const admin = (r, s, n) =>
  r.user.role === "admin"
    ? n()
    : s.status(403).json({
        error: "Admin only",
      });

/* =====================================================
   JWT TOKEN GENERATION
===================================================== */

const token = (u) =>
  jwt.sign(
    { id: u.id },
    process.env.JWT_SECRET,
    { expiresIn: "12h" }
  );

/* =====================================================
   RAZORPAY CONFIGURATION
===================================================== */

const rz = () =>
  new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID,
    key_secret: process.env.RAZORPAY_KEY_SECRET,
  });

/* =====================================================
   USER REGISTRATION
===================================================== */

app.post(
  "/api/register",
  wrap(async (r, s) => {
    const { name, email, password } = r.body;

    if (
      !name ||
      !email ||
      typeof password !== "string" ||
      password.length < 8
    ) {
      return s.status(400).json({
        error:
          "Name, email and 8-character password required",
      });
    }

    const u = await User.create({
      name,
      email: email.toLowerCase(),
      password: await bcrypt.hash(password, 12),
    });

    return s.json({
      token: token(u),
      role: u.role,
    });
  })
);

/* =====================================================
   USER LOGIN
===================================================== */

app.post(
  "/api/login",
  wrap(async (r, s) => {
    const u = await User.findOne({
      email: String(r.body.email).toLowerCase(),
    });

    if (
      !u ||
      !(await bcrypt.compare(
        String(r.body.password),
        u.password
      ))
    ) {
      return s.status(401).json({
        error: "Invalid credentials",
      });
    }

    return s.json({
      token: token(u),
      role: u.role,
    });
  })
);

/* =====================================================
   FORGOT PASSWORD - SEND OTP
===================================================== */

app.post(
  "/api/forgot-password",
  wrap(async (r, s) => {
    const email = normalizeResetEmail(r.body.email);

    if (
      !email ||
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      return s.status(400).json({
        error: "Enter a valid email address",
      });
    }

    if (
      !process.env.SMTP_EMAIL ||
      !process.env.SMTP_APP_PASSWORD
    ) {
      return s.status(503).json({
        error: "Password recovery is unavailable",
      });
    }

    const genericResponse = {
      message:
        "If an account exists, a verification code will be sent. Please wait before requesting another code.",
    };

    const user = await User.findOne({
      email,
      role: "customer",
    });

    if (!user) {
      return s.json(genericResponse);
    }

    const otp = crypto
      .randomInt(0, 1000000)
      .toString()
      .padStart(6, "0");

    const now = new Date();

    const otpHash = hashResetOtp(user.id, otp);

    const updated = await User.findOneAndUpdate(
      {
        _id: user._id,

        $or: [
          { resetOtpSentAt: null },
          {
            resetOtpSentAt: {
              $lte: new Date(
                Date.now() - OTP_RESEND_MS
              ),
            },
          },
        ],
      },
      {
        $set: {
          resetOtpHash: otpHash,

          resetOtpExpires: new Date(
            Date.now() + OTP_VALIDITY_MS
          ),

          resetOtpAttempts: 0,
          resetOtpSentAt: now,
        },
      },
      {
        new: true,
        strict: "throw",
      }
    );

    if (!updated) {
      return s.json(genericResponse);
    }

    try {
      await sendResetOtp(user.email, otp);

      console.log("[PASSWORD RESET] Email sent");

    } catch (error) {
      console.error(
        "[PASSWORD RESET] Email delivery failed:",
        error.code || error.name
      );

      await User.updateOne(
        {
          _id: user._id,
          resetOtpHash: otpHash,
        },
        {
          $set: {
            resetOtpHash: null,
            resetOtpExpires: null,
          },
        }
      );
    }

    return s.json(genericResponse);
  })
);

/* =====================================================
   RESET PASSWORD - VERIFY OTP AND UPDATE PASSWORD
===================================================== */

app.post(
  "/api/reset-password",
  wrap(async (r, s) => {
    const email = normalizeResetEmail(r.body.email);

    const { otp, password, confirmPassword } = r.body;

    if (
      !email ||
      typeof otp !== "string" ||
      !/^\d{6}$/.test(otp)
    ) {
      return s.status(400).json({
        error: "Enter a valid email and six-digit OTP",
      });
    }

    if (
      typeof password !== "string" ||
      password.length < 8 ||
      Buffer.byteLength(password, "utf8") > 72
    ) {
      return s.status(400).json({
        error:
          "Password must contain at least 8 characters and no more than 72 UTF-8 bytes",
      });
    }

    if (password !== confirmPassword) {
      return s.status(400).json({
        error: "Passwords do not match",
      });
    }

    const invalidOtp = () =>
      s.status(400).json({
        error:
          "Invalid or expired OTP. Request a new code if necessary.",
      });

    // Atomically reserve one verification attempt.

    const user = await User.findOneAndUpdate(
      {
        email,
        role: "customer",

        resetOtpHash: {
          $type: "string",
        },

        resetOtpExpires: {
          $gt: new Date(),
        },

        resetOtpAttempts: {
          $lt: OTP_MAX_ATTEMPTS,
        },
      },
      {
        $inc: {
          resetOtpAttempts: 1,
        },
      },
      {
        new: true,
      }
    ).select(
      "+resetOtpHash +resetOtpExpires +resetOtpAttempts"
    );

    if (!user || !user.resetOtpHash) {
      return invalidOtp();
    }

    const suppliedHash = hashResetOtp(user.id, otp);

    const actual = Buffer.from(
      user.resetOtpHash,
      "hex"
    );

    const supplied = Buffer.from(
      suppliedHash,
      "hex"
    );

    if (
      actual.length !== supplied.length ||
      !crypto.timingSafeEqual(actual, supplied)
    ) {
      return invalidOtp();
    }

    const hashedPassword = await bcrypt.hash(
      password,
      12
    );

    // Consume the OTP and update the password atomically.

    const updated = await User.findOneAndUpdate(
      {
        _id: user._id,
        role: "customer",

        resetOtpHash: user.resetOtpHash,

        resetOtpExpires: {
          $gt: new Date(),
        },

        resetOtpAttempts: {
          $lte: OTP_MAX_ATTEMPTS,
        },
      },
      {
        $set: {
          password: hashedPassword,
          resetOtpHash: null,
          resetOtpExpires: null,
          resetOtpAttempts: 0,
        },
      },
      {
        new: true,
        strict: "throw",
      }
    );

    if (!updated) {
      return invalidOtp();
    }

    console.log("[PASSWORD RESET] Password updated");

    return s.json({
      
      message:
        "Password reset successful. Login with your new password.",
    });
  })
);

/* =====================================================
   EMAIL AND PASSWORD RECOVERY CONFIGURATION
===================================================== */

const OTP_VALIDITY_MS = 5 * 60 * 1000;
const OTP_RESEND_MS = 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;

const mailTransporter = nodemailer.createTransport({
  service: "gmail",

  auth: {
    user: process.env.SMTP_EMAIL,
    pass: process.env.SMTP_APP_PASSWORD,
  },
});

const hashResetOtp = (userId, otp) => {
  return crypto
    .createHmac("sha256", process.env.JWT_SECRET)
    .update(`password-reset:${userId}:${otp}`)
    .digest("hex");
};

const normalizeResetEmail = (email) => {
  return typeof email === "string"
    ? email.trim().toLowerCase()
    : "";
};

const sendResetOtp = async (email, otp) => {
  await mailTransporter.sendMail({
    from: `"Travel Horizon" <${process.env.SMTP_EMAIL}>`,

    to: email,

    subject: "Travel Horizon - Password Reset OTP",

    text:
      `Your password reset OTP is ${otp}. ` +
      "It is valid for 5 minutes. Do not share it.",

    html: `
      <div style="
        max-width:520px;
        margin:auto;
        font-family:Arial,sans-serif;
        border:1px solid #e2e8f0;
        border-radius:16px;
        overflow:hidden;
      ">
        <div style="
          background:#0f766e;
          color:white;
          padding:25px;
          text-align:center;
        ">
          <h1>Travel Horizon</h1>
          <p>Password Recovery</p>
        </div>

        <div style="padding:30px;">
          <h2>Reset your password</h2>

          <p>
            Use the following verification code to
            reset your Travel Horizon password.
          </p>

          <div style="
            background:#f0fdfa;
            color:#0f766e;
            padding:20px;
            text-align:center;
            font-size:36px;
            font-weight:bold;
            letter-spacing:10px;
            border-radius:10px;
          ">
            ${otp}
          </div>

          <p>This code expires in 5 minutes.</p>

          <p>
            If you did not request a password reset,
            you can ignore this email.
          </p>

          <p>Never share this code with anyone.</p>

          <hr style="border:0;border-top:1px solid #ddd;">

          <small>Travel Horizon Support Team</small>
        </div>
      </div>
    `,
  });
};

/* =====================================================
   GET ALL TOUR PACKAGES
===================================================== */

app.get(
  "/api/tours",
  wrap(async (r, s) => {
    const now = new Date();

    const tours = await Tour.find()
      .sort("departure")
      .lean();

    const reservations = await Booking.aggregate([
      {
        $match: {
          $or: [
            {
              status: "paid",
            },
            {
              status: "pending",
              expires: {
                $gt: now,
              },
            },
          ],
        },
      },
      {
        $group: {
          _id: "$tour",
          reservedSeats: {
            $sum: {
              $size: "$travelers",
            },
          },
        },
      },
    ]);

    const reservedMap = new Map(
      reservations.map((item) => [
        String(item._id),
        item.reservedSeats,
      ])
    );

    const result = tours.map((tour) => {
      const reservedSeats =
        reservedMap.get(String(tour._id)) || 0;

      const availableSeats = Math.max(
        0,
        tour.capacity - reservedSeats
      );

      const bookingClosed =
        new Date(tour.departure).getTime() -
          now.getTime() <
        3600000;

      return {
        ...tour,
        reservedSeats,
        availableSeats,
        soldOut: availableSeats === 0,
        bookingClosed,
      };
    });

    return s.json(result);
  })
);

/* =====================================================
   CREATE TOUR PACKAGE
===================================================== */

app.post(
  "/api/tours",
  auth,
  admin,
  wrap(async (r, s) => {
    const {
      name,
      destination,
      description,
      days,
      departure,
      price,
      capacity,
    } = r.body;

    if (
      !name ||
      !destination ||
      !(price > 0) ||
      !(capacity > 0) ||
      !(days > 0) ||
      !(new Date(departure) > new Date())
    ) {
      return s.status(400).json({
        error: "Invalid tour",
      });
    }

    const tour = await Tour.create({
      name,
      destination,
      description,
      days,
      departure,
      price,
      capacity,
    });

    return s.json(tour);
  })
);

/* =====================================================
   UPDATE TOUR PACKAGE
===================================================== */

app.put(
  "/api/tours/:id",
  auth,
  admin,
  wrap(async (r, s) => {
    const {
      name,
      destination,
      description,
      days,
      departure,
      price,
      capacity,
    } = r.body;

    const departureDate = new Date(departure);

    if (
      !name?.trim() ||
      !destination?.trim() ||
      !Number.isInteger(Number(days)) ||
      Number(days) <= 0 ||
      !Number.isFinite(Number(price)) ||
      Number(price) <= 0 ||
      !Number.isInteger(Number(capacity)) ||
      Number(capacity) <= 0 ||
      !(departureDate > new Date())
    ) {
      return s.status(400).json({
        error: "Invalid package details",
      });
    }

    const tour = await Tour.findById(r.params.id);

    if (!tour) {
      return s.status(404).json({
        error: "Package not found",
      });
    }

    const activeBookings = await Booking.find({
      tour: tour._id,

      $or: [
        {
          status: "paid",
        },
        {
          status: "pending",
          expires: {
            $gt: new Date(),
          },
        },
      ],
    });

    const reservedSeats = activeBookings.reduce(
      (total, booking) =>
        total + booking.travelers.length,
      0
    );

    if (Number(capacity) < reservedSeats) {
      return s.status(400).json({
        error:
          `Capacity cannot be less than ${reservedSeats}`,
      });
    }

    if (
      activeBookings.length > 0 &&
      (
        +departureDate !== +tour.departure ||
        Number(days) !== tour.days
      )
    ) {
      return s.status(409).json({
        error:
          "Cannot change departure or duration with active bookings",
      });
    }

    tour.name = name.trim();
    tour.destination = destination.trim();
    tour.description = description;
    tour.days = Number(days);
    tour.departure = departureDate;
    tour.price = Number(price);
    tour.capacity = Number(capacity);

    await tour.save();

    return s.json({
      message: "Package updated successfully",
      tour,
    });
  })
);

/* =====================================================
   DELETE TOUR PACKAGE
===================================================== */

app.delete(
  "/api/tours/:id",
  auth,
  admin,
  wrap(async (r, s) => {
    const tour = await Tour.findById(r.params.id);

    if (!tour) {
      return s.status(404).json({
        error: "Package not found",
      });
    }

    const existingBookings = await Booking.exists({
      tour: tour._id,
    });

    if (existingBookings) {
      return s.status(409).json({
        error:
          "Cannot delete a package with existing bookings",
      });
    }

    await Tour.findByIdAndDelete(tour._id);

    return s.json({
      message: "Package deleted successfully",
    });
  })
);

/* =====================================================
   GET BOOKINGS
===================================================== */

app.get(
  "/api/bookings",
  auth,
  wrap(async (r, s) => {
    const bookings = await Booking.find(
      r.user.role === "admin"
        ? {}
        : { user: r.user.id }
    ).sort("-createdAt");

    return s.json(bookings);
  })
);

/* =====================================================
   CREATE BOOKING
===================================================== */

app.post(
  "/api/bookings",
  auth,
  upload.array("documents", 10),
  wrap(async (r, s) => {
    let saved = false;

    try {
      const travelers = JSON.parse(r.body.travelers);

      const tour = await Tour.findById(r.body.tour);

      if (
        !tour ||
        tour.departure - Date.now() < 3600000 ||
        !Array.isArray(travelers) ||
        !travelers.length ||
        travelers.length !== r.files.length ||
        travelers.some(
          (t) =>
            ![
              "name",
              "dob",
              "gender",
              "phone",
              "email",
              "emergency",
              "idType",
            ].every(
              (k) =>
                typeof t[k] === "string" &&
                t[k].trim()
            )
        )
      ) {
        return s.status(400).json({
          error:
            "Valid departure and all traveler details/documents required",
        });
      }

      const active = await Booking.find({
        tour: tour.id,

        $or: [
          {
            status: "paid",
          },
          {
            status: "pending",
            expires: {
              $gt: new Date(),
            },
          },
        ],
      });

      const reservedSeats = active.reduce(
        (a, b) => a + b.travelers.length,
        0
      );

      if (
        reservedSeats + travelers.length >
        tour.capacity
      ) {
        return s.status(409).json({
          error: "Not enough seats",
        });
      }

      const b = await Booking.create({
        user: r.user.id,

        tour: tour.id,

        travelers: travelers.map((t, i) => ({
          ...t,
          document: r.files[i].filename,
        })),

        amount: tour.price * travelers.length,

        expires: new Date(
          Math.min(
            Date.now() + 3600000,
            +tour.departure
          )
        ),
      });

      saved = true;

      return s.json(b);

    } finally {
      if (!saved) {
        for (const f of r.files || []) {
          try {
            fs.rmSync(f.path, {
              force: true,
            });
          } catch (error) {
            console.error(
              "Upload cleanup failed:",
              error.message
            );
          }
        }
      }
    }
  })
);

/* =====================================================
   BOOKING OWNERSHIP HELPER
===================================================== */

const own = async (r) =>
  Booking.findOne({
    _id: r.params.id,

    ...(r.user.role === "admin"
      ? {}
      : { user: r.user.id }),
  });

/* =====================================================
   DOWNLOAD PRIVATE TRAVELER DOCUMENT
===================================================== */

app.get(
  "/api/bookings/:id/document/:i",
  auth,
  wrap(async (r, s) => {
    const b = await own(r);

    const f =
      b?.travelers[Number(r.params.i)]?.document;

    if (!f) {
      return s.sendStatus(404);
    }

    return s.download(
      path.join(dir, path.basename(f)),
      "identity-document"
    );
  })
);

/* =====================================================
   STALE ORDER CLAIM DETECTION
===================================================== */

/* =====================================================
   RAZORPAY ORDER RECONCILIATION HELPER
===================================================== */

const findRazorpayOrdersByReceipt = async (booking) => {
  if (
    !process.env.RAZORPAY_KEY_ID?.startsWith("rzp_test_") ||
    !process.env.RAZORPAY_KEY_SECRET
  ) {
    throw new Error("Razorpay test keys required");
  }

  const razorpay = rz();

  const receipt = String(booking._id);

  const matches = new Map();

  const seenOrders = new Set();

  const pageSize = 100;

  const maxPages = 100;

  let skip = 0;

  for (let page = 0; page < maxPages; page++) {
    const result = await razorpay.orders.all({
      count: pageSize,
      skip,
    });

    if (!Array.isArray(result.items)) {
      throw new Error("Invalid Razorpay order response");
    }

    const orders = result.items;

    for (const order of orders) {
      if (!order.id || seenOrders.has(order.id)) {
        throw new Error(
          "Order pagination changed; reconciliation incomplete"
        );
      }

      seenOrders.add(order.id);

      if (order.receipt === receipt) {
        matches.set(order.id, order);
      }
    }

    if (orders.length < pageSize) {
      return [...matches.values()];
    }

    skip += orders.length;
  }

  throw new Error(
    "Order search limit reached; reconciliation incomplete"
  );
};


/* =====================================================
   INSPECT BOOKING PAYMENT OUTCOME
===================================================== */

const inspectBookingPaymentOutcome = async (booking) => {
  const orders =
    await findRazorpayOrdersByReceipt(booking);

  // No matching order visible

  if (orders.length === 0) {
    return {
      outcome: "NO_ORDER_FOUND",
      orderCount: 0,
      safeToUnlock: false,
      message:
        "No matching order found. Payment outcome remains uncertain.",
    };
  }

  // Multiple orders require manual investigation

  if (orders.length > 1) {
    return {
      outcome: "MULTIPLE_ORDERS_FOUND",
      orderCount: orders.length,
      orderIds: orders.map((order) => order.id),
      safeToUnlock: false,
      message:
        "Multiple Razorpay orders require administrator investigation.",
    };
  }

  const razorpay = rz();

  // Fetch the latest provider state

  const order = await razorpay.orders.fetch(
    orders[0].id
  );

  const expectedAmount = Math.round(
    booking.amount * 100
  );

  // Validate order ownership and amount

  if (
    order.receipt !== String(booking._id) ||
    order.amount !== expectedAmount ||
    order.currency !== "INR" ||
    (booking.order && booking.order !== order.id)
  ) {
    return {
      outcome: "ORDER_DETAILS_MISMATCH",
      orderId: order.id,
      safeToUnlock: false,
      message:
        "Razorpay order details do not match the booking.",
    };
  }

  // Retrieve payments associated with the order

  const paymentResult =
    await razorpay.orders.fetchPayments(order.id);

  if (!Array.isArray(paymentResult.items)) {
    throw new Error("Invalid Razorpay payment response");
  }

  const payments = paymentResult.items;

  const capturedPayments = payments.filter(
    (payment) => payment.status === "captured"
  );

  const authorizedPayments = payments.filter(
    (payment) => payment.status === "authorized"
  );

  const expired =
    !booking.expires ||
    new Date(booking.expires) <= new Date();

  // Captured payment requires validation and review

  if (
    capturedPayments.length > 0 ||
    order.status === "paid" ||
    order.amount_paid > 0
  ) {
    return {
      outcome: "PAYMENT_REVIEW_REQUIRED",
      orderId: order.id,
      orderStatus: order.status,
      capturedPaymentIds: capturedPayments.map(
        (payment) => payment.id
      ),
      expired,
      safeToUnlock: false,
      message:
        "Payment activity detected. Administrator review required.",
    };
  }

  // Authorized payments may still be captured

  if (authorizedPayments.length > 0) {
    return {
      outcome: "PAYMENT_AUTHORIZED",
      orderId: order.id,
      expired,
      safeToUnlock: false,
      message:
        "An authorized payment requires further reconciliation.",
    };
  }

  // Existing unpaid order requires recovery review

  return {
    outcome: "EXISTING_ORDER_FOUND",
    orderId: order.id,
    orderStatus: order.status,
    amount: order.amount / 100,
    currency: order.currency,
    expired,
    paymentStatuses: payments.map(
      (payment) => payment.status
    ),
    safeToUnlock: false,
    message:
      "Existing order found. Recovery eligibility must be checked.",
  };
};

const ORDER_CLAIM_TIMEOUT_MS = 5 * 60 * 1000;

const detectStaleOrderClaims = async () => {
  const cutoff = new Date(
    Date.now() - ORDER_CLAIM_TIMEOUT_MS
  );

  const result = await Booking.updateMany(
    {
      status: "pending",

      orderClaimed: true,

      reconciliationRequired: {
        $ne: true,
      },

      $or: [
        {
          orderClaimedAt: {
            $lte: cutoff,
          },
        },
        {
          orderClaimedAt: null,
        },
        {
          orderClaimedAt: {
            $exists: false,
          },
        },
      ],
    },
    {
      $set: {
        reconciliationRequired: true,

        lastOrderError:
          "Stale or unresolved order claim detected",
      },
    }
  );

  if (result.modifiedCount > 0) {
    console.warn(
      "[RECONCILIATION] Stale claims detected:",
      result.modifiedCount
    );
  }

  return result.modifiedCount;
};

/* =====================================================
   NO EXISTING ORDER FILTER
===================================================== */

const noOrder = {
  $or: [
    {
      order: {
        $exists: false,
      },
    },
    {
      order: null,
    },
    {
      order: "",
    },
  ],
};

/* =====================================================
   ATOMIC RAZORPAY ORDER CREATION
===================================================== */

app.post(
  "/api/bookings/:id/order",
  auth,
  wrap(async (r, s) => {
    const b = await own(r);

    if (
      !b ||
      b.status !== "pending" ||
      b.expires <= new Date() ||
      b.reconciliationRequired
    ) {
      return s.status(409).json({
        error: "Booking unavailable",
      });
    }

    if (
      !process.env.RAZORPAY_KEY_ID?.startsWith(
        "rzp_test_"
      ) ||
      !process.env.RAZORPAY_KEY_SECRET
    ) {
      return s.status(503).json({
        error: "Configure Razorpay test keys",
      });
    }

    console.log(
      "[PAYMENT] Request received:",
      b.id
    );

    // Reuse an existing order

    if (b.order) {
      const order = await rz().orders.fetch(b.order);

      if (order.status === "paid") {
        return s.status(409).json({
          error:
            "Payment already received; reconciliation required",
        });
      }

      console.log(
        "[PAYMENT] Reusing order:",
        order.id
      );

      return s.json({
        order,
        key: process.env.RAZORPAY_KEY_ID,
      });
    }

    // Atomically acquire the order claim

    const claim = await Booking.findOneAndUpdate(
      {
        _id: b._id,

        status: "pending",

        expires: {
          $gt: new Date(),
        },

        orderClaimed: {
          $ne: true,
        },

        reconciliationRequired: {
          $ne: true,
        },

        ...noOrder,
      },
      {
        $set: {
          orderClaimed: true,
          orderClaimedAt: new Date(),
          lastOrderError: null,
        },

        $inc: {
          orderCreationAttempts: 1,
        },
      },
      {
        new: true,
      }
    );

    if (!claim) {
      console.log(
        "[PAYMENT] Claim rejected:",
        b.id
      );

      return s.status(409).json({
        error:
          "Order creation in progress or requires reconciliation",
      });
    }

    console.log(
      "[PAYMENT] Claim acquired:",
      claim.id
    );

    try {
      console.log(
        "[PAYMENT] Contacting Razorpay"
      );

      const order = await rz().orders.create({
        amount: Math.round(claim.amount * 100),

        currency: "INR",

        receipt: claim.id,
      });

      console.log(
        "[PAYMENT] Order created:",
        order.id
      );

      // Persist the order and release the claim

      const result = await Booking.updateOne(
        {
          _id: claim._id,

          orderClaimed: true,

          orderClaimedAt: claim.orderClaimedAt,

          ...noOrder,
        },
        {
          $set: {
            order: order.id,

            orderClaimed: false,

            orderClaimedAt: null,

            lastOrderError: null,
          },
        }
      );

      if (result.matchedCount !== 1) {
        throw new Error(
          "Order persistence conflict"
        );
      }

      console.log(
        "[PAYMENT] Order saved in MongoDB:",
        order.id
      );

      // Recheck the booking after persistence

      const latest = await Booking.findById(
        claim._id
      );

      if (
        !latest ||
        latest.status !== "pending" ||
        latest.expires <= new Date() ||
        latest.reconciliationRequired
      ) {
        return s.status(409).json({
          error:
            "Booking unavailable; reconciliation may be required",
        });
      }

      return s.json({
        order,
        key: process.env.RAZORPAY_KEY_ID,
      });

    } catch (e) {
      console.error(
        "[PAYMENT] Order creation or persistence failed:",
        claim.id,
        e.statusCode || e.name || "Unknown error"
      );

      // Never automatically release an uncertain claim

      await Booking.updateOne(
        {
          _id: claim._id,

          orderClaimed: true,

          orderClaimedAt: claim.orderClaimedAt,
        },
        {
          $set: {
            reconciliationRequired: true,

            lastOrderError:
              "Order creation or persistence outcome uncertain",
          },
        }
      );

      return s.status(503).json({
        error:
          "Order outcome uncertain; administrator reconciliation required",
      });
    }
  })
);

/* =====================================================
   PAYMENT VERIFICATION
===================================================== */

app.post(
  "/api/bookings/:id/verify",
  auth,
  wrap(async (r, s) => {
    const b = await own(r);

    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    } = r.body;

    if (
      !b ||
      !b.order ||
      b.order !== razorpay_order_id ||
      typeof razorpay_payment_id !== "string" ||
      !/^pay_[A-Za-z0-9]+$/.test(
        razorpay_payment_id
      ) ||
      typeof razorpay_signature !== "string" ||
      !/^[a-fA-F0-9]{64}$/.test(
        razorpay_signature
      )
    ) {
      return s.status(400).json({
        error: "Invalid payment details",
      });
    }

    // Verify Razorpay signature

    const expected = crypto
      .createHmac(
        "sha256",
        process.env.RAZORPAY_KEY_SECRET
      )
      .update(
        `${b.order}|${razorpay_payment_id}`
      )
      .digest();

    if (
      !crypto.timingSafeEqual(
        expected,
        Buffer.from(
          razorpay_signature,
          "hex"
        )
      )
    ) {
      return s.status(400).json({
        error: "Invalid signature",
      });
    }

if (
  b.status === "cancelled" &&
  b.payment === razorpay_payment_id
) {
  return s.status(409).json({
    error: "This booking has already been cancelled",
  });
}

    // Idempotent verification

    if (
      b.status === "paid" &&
      b.payment === razorpay_payment_id
    ) {
      console.log(
        "[PAYMENT] Verification replay accepted:",
        b.id
      );

      return s.json(b);
    }

    // Fetch payment directly from Razorpay

    const payment = await rz().payments.fetch(
      razorpay_payment_id
    );

    if (
      payment.status !== "captured" ||
      payment.amount !==
        Math.round(b.amount * 100) ||
      payment.currency !== "INR" ||
      payment.order_id !== b.order
    ) {
      return s.status(409).json({
        error:
          "Payment not captured or details mismatch",
      });
    }

    // Atomically confirm payment

    const updated = await Booking.findOneAndUpdate(
      {
        _id: b._id,

        status: "pending",

        order: b.order,

        expires: {
          $gt: new Date(),
        },

        reconciliationRequired: {
          $ne: true,
        },
      },
      {
        $set: {
          status: "paid",

          payment: payment.id,

          paymentVerifiedAt: new Date(),
        },

        $addToSet: {
          capturedPaymentIds: payment.id,
        },
      },
      {
        new: true,
      }
    );

    if (updated) {
      console.log(
        "[PAYMENT] Payment verified:",
        payment.id
      );

      return s.json(updated);
    }

    const latest = await Booking.findById(
      b._id
    );

    if (
      latest?.status === "paid" &&
      latest.payment === payment.id
    ) {
      return s.json(latest);
    }

if (
  latest?.status === "cancelled" &&
  latest.payment === payment.id
) {
  return s.status(409).json({
    error: "This booking has already been cancelled",
  });
}

    // Payment captured but booking unavailable

    await Booking.updateOne(
      {
        _id: b._id,
      },
      {
        $set: {
          reconciliationRequired: true,
        },

        $addToSet: {
          capturedPaymentIds: payment.id,
        },
      }
    );

    console.warn(
      "[RECONCILIATION] Captured payment requires review:",
      b.id
    );

    return s.status(409).json({
      error:
        "Payment captured but booking unavailable; administrator reconciliation required. Do not pay again.",
    });
  })
);

/* =====================================================
   ATOMIC BOOKING CANCELLATION
===================================================== */


/* =====================================================
   CANCELLATION AND REFUND MANAGEMENT
===================================================== */

const refundPolicy = (booking, tour) => {
  const remainingHours =
    (new Date(tour.departure).getTime() - Date.now()) /
    (1000 * 60 * 60);

  if (!Number.isFinite(remainingHours) || remainingHours <= 0) {
    throw new Error(
      "Cancellation is unavailable after departure"
    );
  }

  let percentage = 0;

  if (remainingHours >= 168) {
    percentage = 100;
  } else if (remainingHours >= 72) {
    percentage = 75;
  } else if (remainingHours >= 24) {
    percentage = 50;
  }

  const totalPaise = Math.round(booking.amount * 100);

  if (!Number.isSafeInteger(totalPaise) || totalPaise <= 0) {
    throw new Error("Invalid booking amount");
  }

  const refundPaise = Math.round(
    totalPaise * percentage / 100
  );

  return {
    bookingAmount: totalPaise / 100,
    refundPercentage: percentage,
    refundAmount: refundPaise / 100,
    refundPaise,
    cancellationCharge:
      (totalPaise - refundPaise) / 100,
    departure: tour.departure,
    remainingHours,
  };
};


/* =====================================================
   REMOVE CANCELLED BOOKING DOCUMENTS
===================================================== */

const cleanupCancelledDocuments = (booking) => {
  for (const traveler of booking.travelers || []) {
    if (!traveler.document) continue;

    try {
      fs.rmSync(
        path.join(
          dir,
          path.basename(traveler.document)
        ),
        { force: true }
      );
    } catch (error) {
      console.error(
        "[CANCELLATION] Document cleanup failed:",
        error.message
      );
    }
  }
};


/* =====================================================
   RAZORPAY REFUND RESPONSE VALIDATION
===================================================== */

const applyRefundResult = async (booking, refund) => {
  if (
    !refund?.id ||
    refund.payment_id !== booking.payment ||
    refund.amount !== Math.round(booking.refundAmount * 100) ||
    (booking.refundId && booking.refundId !== refund.id) ||
    refund.notes?.bookingId !== String(booking._id)
  ) {
    throw new Error("Refund details mismatch");
  }

  const processed = refund.status === "processed";

  const refundStatus =
    processed
      ? "processed"
      : refund.status === "pending"
        ? "pending"
        : refund.status === "failed"
          ? "failed"
          : "review_required";

  const changes = {
    refundId: refund.id,
    refundStatus,
    refundClaimed: !processed,
    refundError:
      refundStatus === "failed" ||
      refundStatus === "review_required"
        ? "Refund requires administrator review"
        : null,
  };

  if (processed) {
    changes.status = "cancelled";
    changes.cancelledAt = new Date();
    changes.refundProcessedAt = new Date();
    changes.refundClaimedAt = null;
  }

  const updated = await Booking.findOneAndUpdate(
    {
      _id: booking._id,
      status: "paid",
      refundClaimed: true,
      payment: booking.payment,
      refundClaimedAt: booking.refundClaimedAt,
      refundAmount: booking.refundAmount,

      $or: [
        { refundId: null },
        { refundId: refund.id },
      ],
    },
    {
      $set: changes,
    },
    {
      new: true,
    }
  );

  if (!updated) {
    const latest = await Booking.findById(booking._id);

    if (
      latest?.status === "cancelled" &&
      latest.refundId === refund.id &&
      latest.refundStatus === "processed"
    ) {
      return latest;
    }

    throw new Error("Refund persistence conflict");
  }

  if (processed) {
    cleanupCancelledDocuments(updated);
  }

  return updated;
};


/* =====================================================
   GET CANCELLATION QUOTATION
===================================================== */

app.get(
  "/api/bookings/:id/cancellation-quote",
  auth,
  wrap(async (r, s) => {
    const booking = await own(r);

    if (!booking) {
      return s.status(404).json({
        error: "Booking not found",
      });
    }

    if (
      booking.orderClaimed ||
      booking.reconciliationRequired ||
      booking.refundClaimed ||
      booking.cancellationRequestedAt ||
      booking.status !== "paid" ||
      !booking.payment ||
      !booking.order
    ) {
      return s.status(409).json({
        error: "Booking is not eligible for cancellation",
      });
    }

    const tour = await Tour.findById(booking.tour);

    if (!tour) {
      return s.status(404).json({
        error: "Tour not found",
      });
    }

    if (!(tour.departure > new Date())) {
      return s.status(409).json({
        error: "Tour has already departed",
      });
    }

    return s.json({
      bookingId: booking.id,
      tourName: tour.name,
      ...refundPolicy(booking, tour),
    });
  })
);


/* =====================================================
   CANCEL BOOKING AND INITIATE REFUND
===================================================== */

app.post(
  "/api/bookings/:id/cancel",
  auth,
  wrap(async (r, s) => {
    const booking = await own(r);

    if (!booking) {
      return s.status(404).json({
        error: "Booking not found",
      });
    }

    // Return existing cancellation without another refund.

    if (booking.status === "cancelled") {
      return s.json(booking);
    }

    if (
      booking.refundClaimed ||
      booking.cancellationRequestedAt
    ) {
      return s.status(409).json({
        error:
          "Cancellation already initiated. Check refund status.",
      });
    }

    if (
      booking.orderClaimed ||
      booking.reconciliationRequired
    ) {
      return s.status(409).json({
        error:
          "Payment outcome unresolved. Administrator review required.",
      });
    }

    /* ===============================================
       UNPAID BOOKING CANCELLATION
    =============================================== */

    if (booking.status === "pending") {
      if (booking.order) {
        return s.status(409).json({
          error:
            "Existing payment order requires reconciliation before cancellation",
        });
      }

      const cancelled = await Booking.findOneAndUpdate(
        {
          _id: booking._id,
          status: "pending",
          orderClaimed: { $ne: true },
          reconciliationRequired: { $ne: true },
          ...noOrder,
        },
        {
          $set: {
            status: "cancelled",
            cancelledAt: new Date(),
            cancelledBy: r.user._id,
            cancellationReason: "Unpaid reservation cancelled",
            refundStatus: "not_applicable",
          },
        },
        {
          new: true,
        }
      );

      if (!cancelled) {
        return s.status(409).json({
          error: "Booking no longer cancellable",
        });
      }

      cleanupCancelledDocuments(cancelled);

      return s.json(cancelled);
    }

    /* ===============================================
       CONFIRMED BOOKING CANCELLATION
    =============================================== */

    if (
      booking.status !== "paid" ||
      !booking.payment ||
      !booking.order
    ) {
      return s.status(409).json({
        error: "Booking is not eligible for cancellation",
      });
    }

    const tour = await Tour.findById(booking.tour);

    if (!tour || !(tour.departure > new Date())) {
      return s.status(409).json({
        error: "Cancellation unavailable after departure",
      });
    }

    const quote = refundPolicy(booking, tour);

    // Require explicit acceptance of the refund amount.

    if (
      r.body.confirm !== true ||
      r.body.expectedRefundPaise !== quote.refundPaise
    ) {
      return s.status(409).json({
        error:
          "Refund quotation changed or was not accepted. Request a fresh quotation.",
      });
    }

    if (
      !process.env.RAZORPAY_KEY_ID?.startsWith("rzp_test_") ||
      !process.env.RAZORPAY_KEY_SECRET
    ) {
      return s.status(503).json({
        error: "Configure Razorpay test credentials",
      });
    }

    /* ===============================================
       VERIFY ORIGINAL CAPTURED PAYMENT
    =============================================== */

    const razorpay = rz();

    const payment = await razorpay.payments.fetch(
      booking.payment
    );
console.log("[REFUND DIAGNOSTIC]", {
  bookingId: booking.id,
  paymentId: payment.id,
  paymentStatus: payment.status,
  paymentAmount: payment.amount,
  expectedAmount: Math.round(booking.amount * 100),
  currency: payment.currency,
  amountRefunded: payment.amount_refunded,
  refundStatus: payment.refund_status,
  actualOrder: payment.order_id,
  expectedOrder: booking.order,
});
    if (
      payment.status !== "captured" ||
      payment.id !== booking.payment ||
      payment.order_id !== booking.order ||
      payment.currency !== "INR" ||
      payment.amount !== Math.round(booking.amount * 100) ||
      payment.amount_refunded !== 0
    ) {
      return s.status(409).json({
        error:
          "Original payment or existing refund requires administrator review",
      });
    }

    // Recheck the departure and refund tier.

    const latestTour = await Tour.findById(booking.tour);

    if (!latestTour || !(latestTour.departure > new Date())) {
      return s.status(409).json({
        error: "Cancellation period has ended",
      });
    }

    const finalQuote = refundPolicy(booking, latestTour);

    if (
      finalQuote.refundPaise !== quote.refundPaise
    ) {
      return s.status(409).json({
        error: "Refund amount changed. Request a fresh quotation.",
      });
    }

    /* ===============================================
       ATOMIC CANCELLATION CLAIM
    =============================================== */

    const claimTime = new Date();

    const claim = await Booking.findOneAndUpdate(
      {
        _id: booking._id,
        status: "paid",
        payment: booking.payment,
        order: booking.order,
        amount: booking.amount,

        reconciliationRequired: { $ne: true },
        orderClaimed: { $ne: true },
        refundClaimed: { $ne: true },

        cancellationRequestedAt: null,
        refundId: null,

        $or: [
          { refundStatus: "not_requested" },
          { refundStatus: { $exists: false } },
        ],
      },
      {
        $set: {
          cancellationRequestedAt: claimTime,
          cancelledBy: r.user._id,

          cancellationReason:
            typeof r.body.reason === "string"
              ? r.body.reason.trim().slice(0, 300)
              : "Customer requested cancellation",

          refundPercentage: finalQuote.refundPercentage,
          refundAmount: finalQuote.refundAmount,
          cancellationCharge:
            finalQuote.cancellationCharge,

          refundClaimed: true,
          refundClaimedAt: claimTime,
          refundStatus: "processing",
          refundError: null,
        },
      },
      {
        new: true,
      }
    );

    if (!claim) {
      return s.status(409).json({
        error: "Cancellation already initiated or booking changed",
      });
    }

    /* ===============================================
       ZERO REFUND CANCELLATION
    =============================================== */

    if (finalQuote.refundPaise === 0) {
      const cancelled = await Booking.findOneAndUpdate(
        {
          _id: claim._id,
          status: "paid",
          refundClaimed: true,
          refundClaimedAt: claimTime,
          refundStatus: "processing",
        },
        {
          $set: {
            status: "cancelled",
            cancelledAt: new Date(),
            refundStatus: "not_applicable",
            refundClaimed: false,
            refundClaimedAt: null,
          },
        },
        {
          new: true,
        }
      );

      if (!cancelled) {
        return s.status(409).json({
          error: "Cancellation state changed. Contact administrator.",
        });
      }

      cleanupCancelledDocuments(cancelled);

      return s.json(cancelled);
    }

    /* ===============================================
       INITIATE RAZORPAY REFUND
    =============================================== */

    let refund;

    try {
      refund = await razorpay.payments.refund(
        claim.payment,
        {
          amount: finalQuote.refundPaise,

          speed: "normal",

          receipt: "refund_" + claim.id,

          notes: {
            bookingId: claim.id,
            purpose: "Travel Horizon cancellation",
          },
        }
      );

      console.log(
        "[REFUND] Razorpay response:",
        claim.id,
        refund.id,
        refund.status
      );

      const updated = await applyRefundResult(
        claim,
        refund
      );

      return s.json(updated);

    } catch (error) {
      console.error("[REFUND] Outcome requires review:", {
  bookingId: claim.id,
  statusCode: error.statusCode,
  name: error.name,
  message: error.message,
  providerCode: error.error?.code,
  description: error.error?.description,
  reason: error.error?.reason,
});

      const changes = {
        refundStatus: "review_required",
        refundError:
          "Refund outcome uncertain. Do not submit another refund.",
      };

      // Preserve the provider refund ID when available.

      if (
        refund?.id &&
        refund.payment_id === claim.payment &&
        refund.amount === finalQuote.refundPaise &&
        refund.notes?.bookingId === claim.id
      ) {
        changes.refundId = refund.id;
      }

      await Booking.updateOne(
        {
          _id: claim._id,
          status: "paid",
          refundClaimed: true,
          refundClaimedAt: claimTime,
          refundStatus: "processing",
        },
        {
          $set: changes,
        }
      );

      return s.status(503).json({
        error:
          "Refund outcome requires review. Do not cancel again.",
      });
    }
  })
);


/* =====================================================
   SYNCHRONIZE REFUND STATUS
===================================================== */

app.post(
  "/api/bookings/:id/refund-status",
  auth,
  wrap(async (r, s) => {
    const booking = await own(r);

    if (!booking) {
      return s.status(404).json({
        error: "Booking not found",
      });
    }

    if (
      booking.status === "cancelled" &&
      ["processed", "not_applicable"].includes(
        booking.refundStatus
      )
    ) {
      return s.json(booking);
    }

    if (!booking.cancellationRequestedAt) {
      return s.status(409).json({
        error: "No cancellation has been requested",
      });
    }

    if (!booking.refundId) {
      return s.status(409).json({
        error:
          "Refund ID unavailable. Administrator must review the Razorpay dashboard. Do not retry cancellation.",
      });
    }

    if (
      !process.env.RAZORPAY_KEY_ID?.startsWith("rzp_test_") ||
      !process.env.RAZORPAY_KEY_SECRET
    ) {
      return s.status(503).json({
        error: "Configure Razorpay test credentials",
      });
    }

    try {
      const refund = await rz().refunds.fetch(
        booking.refundId
      );

      const updated = await applyRefundResult(
        booking,
        refund
      );

      return s.json(updated);

    } catch (error) {
      console.error(
        "[REFUND] Status synchronization failed:",
        booking.id,
        error.statusCode || error.name
      );

      return s.status(503).json({
        error:
          "Unable to synchronize refund status. Please check again later.",
      });
    }
  })
);


/* =====================================================
   ADMINISTRATOR REFUND MONITORING
===================================================== */

app.get(
  "/api/admin/refunds",
  auth,
  admin,
  wrap(async (r, s) => {
    const bookings = await Booking.find({
      cancellationRequestedAt: { $ne: null },
    })
      .select(
        "_id tour amount status payment " +
        "cancellationRequestedAt cancelledAt " +
        "cancellationReason refundPercentage " +
        "refundAmount cancellationCharge " +
        "refundId refundStatus refundClaimed " +
        "refundProcessedAt refundError"
      )
      .sort("-cancellationRequestedAt")
      .lean();

    return s.json({
      total: bookings.length,
      bookings,
    });
  })
);


/* =====================================================
   GLOBAL ERROR HANDLER
===================================================== */

/* =====================================================
   ADMIN PAYMENT RECONCILIATION API
===================================================== */

// List unresolved bookings

app.get(
  "/api/admin/reconciliation",
  auth,
  admin,
  wrap(async (r, s) => {
    const bookings = await Booking.find({
      $or: [
        { reconciliationRequired: true },
        { orderClaimed: true },
      ],
    })
      .select(
        "_id tour amount status expires order payment " +
        "orderClaimed orderClaimedAt orderCreationAttempts " +
        "reconciliationRequired lastOrderError " +
        "lastReconciliationAt reconciledAt " +
        "reconciliationNote capturedPaymentIds " +
        "createdAt updatedAt"
      )
      .sort("-updatedAt")
      .lean();

    const result = bookings.map((booking) => ({
      ...booking,

      expired:
        !booking.expires ||
        new Date(booking.expires) <= new Date(),

      staleClaim:
        booking.orderClaimed === true &&
        (
          !booking.orderClaimedAt ||
          Date.now() -
            new Date(booking.orderClaimedAt).getTime() >=
            ORDER_CLAIM_TIMEOUT_MS
        ),
    }));

    return s.json({
      total: result.length,
      bookings: result,
    });
  })
);


/* =====================================================
   INSPECT UNRESOLVED BOOKING
===================================================== */

app.post(
  "/api/admin/reconciliation/:id/inspect",
  auth,
  admin,
  wrap(async (r, s) => {
    if (!mongoose.isValidObjectId(r.params.id)) {
      return s.status(400).json({
        error: "Invalid booking ID",
      });
    }

    const booking = await Booking.findById(
      r.params.id
    );

    if (!booking) {
      return s.status(404).json({
        error: "Booking not found",
      });
    }

    if (!booking.reconciliationRequired) {
      return s.status(409).json({
        error:
          "Booking is not flagged for reconciliation",
      });
    }

    console.log(
      "[RECONCILIATION] Inspection started:",
      booking.id
    );

    try {
      const result =
        await inspectBookingPaymentOutcome(booking);

      const updated = await Booking.updateOne(
        {
          _id: booking._id,
          reconciliationRequired: true,
          updatedAt: booking.updatedAt,
        },
        {
          $set: {
            lastReconciliationAt: new Date(),
            reconciliationNote: result.message,
          },
        }
      );

      if (updated.matchedCount !== 1) {
        return s.status(409).json({
          error:
            "Booking changed during inspection. Inspect again.",
        });
      }

      console.log(
        "[RECONCILIATION] Inspection completed:",
        booking.id,
        result.outcome
      );

      return s.json({
        bookingId: booking.id,
        bookingStatus: booking.status,
        amount: booking.amount,
        reconciliationRequired: true,
        inspection: result,
      });

    } catch (error) {
      console.error(
        "[RECONCILIATION] Inspection failed:",
        booking.id,
        error.statusCode || error.name
      );

      return s.status(503).json({
        error:
          "Razorpay inspection failed. Booking remains locked.",
      });
    }
  })
);

app.use((e, r, s, n) => {
  console.error(
    "[SERVER ERROR]",
    e.message
  );

  if (s.headersSent) {
    return n(e);
  }

  return s.status(
    e.code === 11000 ? 409 : 400
  ).json({
    error:
      e.code === 11000
        ? "Email already registered"
        : "Request failed",
  });
});

/* =====================================================
   STALE CLAIM RECONCILIATION MONITOR
===================================================== */

let staleClaimScanRunning = false;

const runStaleClaimScan = async () => {
  if (staleClaimScanRunning) {
    return;
  }

  staleClaimScanRunning = true;

  try {
    await detectStaleOrderClaims();

  } catch (error) {
    console.error(
      "[RECONCILIATION] Scan failed:",
      error.message
    );

  } finally {
    staleClaimScanRunning = false;
  }
};

/* =====================================================
   SERVER STARTUP
   IMPORTANT: ONLY ONE APP.LISTEN DECLARATION
===================================================== */

const PORT = process.env.PORT || 5001;

const server = app.listen(PORT, () => {
  console.log("API ready");

  console.log(
    "[SERVER] Running on port:",
    PORT
  );

  console.log(
    "[RECONCILIATION] Stale claim monitor started"
  );

  // Scan existing claims immediately

  void runStaleClaimScan();

  // Scan every 60 seconds

  setInterval(
    runStaleClaimScan,
    60 * 1000
  );
});

server.on("error", async (error) => {
  if (error.code === "EADDRINUSE") {
    console.error(
      `[SERVER] Port ${PORT} is already in use.`
    );
  } else {
    console.error(
      "[SERVER] Startup failed:",
      error.message
    );
  }

  await mongoose.disconnect();

  process.exit(1);
});

