
import "dotenv/config";
import mongoose from "mongoose";
import Razorpay from "razorpay";
import { Booking } from "./models.js";

const BOOKING_ID = "6b100e5f909690fc05ec6636";
const PAYMENT_ID = "pay_U7B56ZQvJ9ZUTN";
const REFUND_ID = "rfnd_U7CnRttcklOFE2";

async function recoverRefund() {
  try {
    if (
      !process.env.RAZORPAY_KEY_ID?.startsWith("rzp_test_") ||
      !process.env.RAZORPAY_KEY_SECRET
    ) {
      throw new Error("Razorpay test credentials required");
    }

    await mongoose.connect(process.env.MONGO_URI);

    console.log("[DATABASE] Connected");

    if (!Booking.schema.path("refundStatus")) {
      throw new Error("Refund schema missing");
    }

    const booking = await Booking.findById(BOOKING_ID);

    if (!booking) {
      throw new Error("Booking not found");
    }

    if (
      booking.status === "cancelled" &&
      booking.refundId === REFUND_ID &&
      booking.refundStatus === "processed"
    ) {
      console.log("Refund already synchronized");
      return;
    }

    if (
      booking.status !== "paid" ||
      booking.payment !== PAYMENT_ID ||
      booking.reconciliationRequired ||
      booking.orderClaimed ||
      (booking.refundId && booking.refundId !== REFUND_ID)
    ) {
      throw new Error("Booking details mismatch");
    }

    const razorpay = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_KEY_SECRET,
    });

    // Read existing refund. Never create another refund.

    const refund = await razorpay.refunds.fetch(REFUND_ID);

    const payment = await razorpay.payments.fetch(PAYMENT_ID);

    const expectedAmount = Math.round(booking.amount * 100);

    console.log("[RAZORPAY] Refund details:", {
      refundId: refund.id,
      paymentId: refund.payment_id,
      status: refund.status,
      amount: refund.amount / 100,
    });

    if (
      refund.id !== REFUND_ID ||
      refund.payment_id !== PAYMENT_ID ||
      refund.status !== "processed" ||
      refund.amount !== expectedAmount ||
      refund.currency !== "INR" ||
      refund.notes?.bookingId !== BOOKING_ID ||
      payment.id !== PAYMENT_ID ||
      payment.order_id !== booking.order ||
      payment.amount !== expectedAmount ||
      payment.currency !== "INR" ||
      payment.amount_refunded !== expectedAmount
    ) {
      throw new Error(
        "Refund verification failed. No database changes made."
      );
    }

    const refundCreatedAt = new Date(
      refund.created_at * 1000
    );

    if (!Number.isFinite(refundCreatedAt.getTime())) {
      throw new Error("Invalid refund timestamp");
    }

    const updated = await Booking.findOneAndUpdate(
      {
        _id: BOOKING_ID,
        status: "paid",
        payment: PAYMENT_ID,
        order: booking.order,
        amount: booking.amount,
        updatedAt: booking.updatedAt,
        reconciliationRequired: { $ne: true },
        orderClaimed: { $ne: true },
        $or: [
          { refundId: null },
          { refundId: REFUND_ID },
        ],
      },
      {
        $set: {
          status: "cancelled",
          cancelledAt: new Date(),

          cancellationRequestedAt:
            booking.cancellationRequestedAt || refundCreatedAt,

          cancellationReason:
            "Recovered verified Razorpay refund",

          refundPercentage: 100,
          refundAmount: refund.amount / 100,
          cancellationCharge: 0,

          refundId: refund.id,
          refundStatus: "processed",
          refundClaimed: false,
          refundClaimedAt: null,
          refundProcessedAt: new Date(),
          refundError: null,
        },
      },
      {
        new: true,
        runValidators: true,
        strict: "throw",
      }
    );

    if (!updated) {
      throw new Error("Booking state changed during recovery");
    }

    console.log("\n[RECOVERY SUCCESS]");
    console.log({
      bookingId: updated.id,
      status: updated.status,
      refundId: updated.refundId,
      refundAmount: updated.refundAmount,
      refundStatus: updated.refundStatus,
    });

  } catch (error) {
    console.error(
      "[RECOVERY FAILED]",
      error.error?.description || error.message
    );

    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

await recoverRefund();
