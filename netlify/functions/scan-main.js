const { runScanner } = require('./_lib/runScanner');

exports.config = {
  schedule: '0,15,30,45 7-16 * * 1-5'
};

exports.handler = async function handler() {
  try {
    const result = await runScanner();
    return {
      statusCode: 200,
      body: JSON.stringify(result)
    };
  } catch (error) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: error.message })
    };
  }
};
