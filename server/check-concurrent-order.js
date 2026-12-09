
import "dotenv/config";
import Razorpay from "razorpay";

const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});

const bookingId = "6b1005464825542b6dc99218";

async function checkOrders() {
  try {
    const matches = [];
    let skip = 0;

    while (true) {
      const result = await razorpay.orders.all({
        count: 100,
        skip,
      });

      const orders = result.items || [];

      matches.push(
        ...orders.filter(
          order => order.receipt === bookingId
        )
      );

      if (orders.length < 100) break;

      skip += orders.length;
    }

    console.log("Booking ID:", bookingId);
    console.log("Total matching orders:", matches.length);

    console.table(
      matches.map(order => ({
        orderId: order.id,
        amount: order.amount / 100,
        currency: order.currency,
        status: order.status,
        receipt: order.receipt,
      }))
    );

    if (
      matches.length === 1 &&
      matches[0].id === "order_U7AUXM4iYmXpDG"
    ) {
      console.log("PASS: Exactly one matching order.");
    } else {
      console.log("CHECK REQUIRED: Unexpected order records.");
    }

  } catch (error) {
    console.error(
      "Verification failed:",
      error.error?.description || error.message
    );
  }
}

checkOrders();

