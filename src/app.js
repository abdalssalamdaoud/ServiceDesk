// Owner: Abd Alsalam
const express = require('express');
const cors = require('cors');
const errorHandler = require('./middlewares/errorHandler');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

app.get('/api/health', (req, res) => res.json({ success: true, data: null, message: 'OK' }));


app.use((req, res) => res.status(404).json({ success: false, data: null, message: 'Not found' }));
app.use(errorHandler);
module.exports = app;
