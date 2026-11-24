const removeEmpty = data => JSON.parse(JSON.stringify(data, (_, v) => (v === null || v === undefined ? undefined : v)));

export default removeEmpty;
