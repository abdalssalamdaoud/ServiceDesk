// Owner: Mary (starter version)
module.exports = (err, req, res, next) => {
  const status = err.status || 500;
  if (status === 500) console.error(err);
  res.status(status).json({ success: false, data: null, message: status === 500 ? 'Server error' : err.message });
};
