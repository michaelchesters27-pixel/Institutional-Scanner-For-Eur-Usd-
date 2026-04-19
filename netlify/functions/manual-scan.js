const { runScanner } = require('./_lib/runScanner');

exports.handler = async function handler() {
  try {
    const result = await runScanner();
    return {
      statusCode: 200,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(result)
    };
  } catch (error) {
    return {
      statusCode: 500,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ error: error.message })
    };
  }
};
