// Owner: Abd Alsalam
require('dotenv').config();
const app = require('./app');
const connectDB = require('./config/db');

const port = process.env.PORT || 3000;
connectDB()
  .then(() => app.listen(port, () => console.log(`Running on ${port}`)))
  .catch((err) => { console.error(err.message); process.exit(1); });
