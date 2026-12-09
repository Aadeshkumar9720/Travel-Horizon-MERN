
import "dotenv/config";
import Razorpay from "razorpay";

const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});

const bookingId = "6b0ec876119023674db6e4c5";

try {
  const result = await razorpay.orders.all({
    count: 100,
  });

  const matches = result.items.filter(
    order => order.receipt === bookingId
  );

  console.log("Orders checked:", result.items.length);
  console.log("Matching orders:", matches.length);
  console.log(JSON.stringify(matches, null, 2));
} catch (error) {
  console.error(
    error.error?.description || error.message
  );
}
