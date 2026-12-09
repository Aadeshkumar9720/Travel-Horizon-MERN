
import mongoose from "mongoose";

const { Schema } = mongoose;

// ==================== USER MODEL ====================


export const User = mongoose.model(
  "FreshUser",
  new Schema({
    name: String,

    email: {
      type: String,
      unique: true,
    },

    password: String,

    role: {
      type: String,
      default: "customer",
    },

    // PASSWORD RECOVERY FIELDS

    resetOtpHash: {
      type: String,
      default: null,
      select: false,
    },

    resetOtpExpires: {
      type: Date,
      default: null,
      select: false,
    },

    resetOtpAttempts: {
      type: Number,
      default: 0,
      select: false,
    },

    resetOtpSentAt: {
      type: Date,
      default: null,
      select: false,
    },
  })
);


// ==================== TOUR MODEL ====================

export const Tour = mongoose.model(
  "FreshTour",
  new Schema({
    name: String,
    destination: String,
    description: String,
    days: Number,
    departure: Date,
    price: Number,
    capacity: Number,
  })
);

// ==================== BOOKING MODEL ====================

export const Booking = mongoose.model(
  "FreshBooking",
  new Schema(
    {
      user: Schema.Types.ObjectId,

      tour: Schema.Types.ObjectId,

      travelers: [
        {
          name: String,
          dob: String,
          gender: String,
          phone: String,
          email: String,
          emergency: String,
          idType: String,
          document: String,
        },
      ],

      amount: Number,

      status: {
        type: String,
        default: "pending",
      },

      expires: Date,

      // ==================== PAYMENT DETAILS ====================

      order: String,

      payment: String,

      paymentVerifiedAt: Date,

      capturedPaymentIds: {
        type: [String],
        default: [],
      },

      // ==================== ORDER PROTECTION ====================

      orderClaimed: {
        type: Boolean,
        default: false,
      },

      orderClaimedAt: {
        type: Date,
        default: null,
      },

      orderCreationAttempts: {
        type: Number,
        default: 0,
      },

      lastOrderError: {
        type: String,
        default: null,
      },

      // ==================== PAYMENT RECONCILIATION ====================

      reconciliationRequired: {
        type: Boolean,
        default: false,
      },

      lastReconciliationAt: {
        type: Date,
        default: null,
      },

      reconciledAt: {
        type: Date,
        default: null,
      },

      reconciledBy: {
        type: Schema.Types.ObjectId,
        ref: "FreshUser",
        default: null,
      },

      reconciliationNote: {
        type: String,
        default: null,
      },

      // ==================== CANCELLATION DETAILS ====================

      cancelledAt: {
        type: Date,
        default: null,
      },

      cancelledBy: {
        type: Schema.Types.ObjectId,
        ref: "FreshUser",
        default: null,
      },

      cancellationReason: {
        type: String,
        default: null,
      },

      cancellationRequestedAt: {
        type: Date,
        default: null,
      },

      // ==================== REFUND DETAILS ====================

      refundPercentage: {
        type: Number,
        default: 0,
      },

      refundAmount: {
        type: Number,
        default: 0,
      },

      cancellationCharge: {
        type: Number,
        default: 0,
      },

      refundId: {
        type: String,
        default: null,
      },

      refundStatus: {
        type: String,
        enum: [
          "not_requested",
          "not_applicable",
          "processing",
          "pending",
          "processed",
          "failed",
          "review_required",
        ],
        default: "not_requested",
      },

      refundClaimed: {
        type: Boolean,
        default: false,
      },

      refundClaimedAt: {
        type: Date,
        default: null,
      },

      refundProcessedAt: {
        type: Date,
        default: null,
      },

      refundError: {
        type: String,
        default: null,
      },
    },

    {
      timestamps: true,
    }
  )
);
