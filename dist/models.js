export async function fetchModels() {
    const res = await fetch('https://openrouter.ai/api/v1/models');
    const data = await res.json();
    return data.data;
}
// Find models by criteria
export async function findModels(filter) {
    const models = await fetchModels();
    return models.filter((m) => {
        if (filter.author && !m.id.startsWith(filter.author + '/'))
            return false;
        if (filter.minContext && m.context_length < filter.minContext)
            return false;
        if (filter.maxPromptPrice) {
            const price = parseFloat(m.pricing.prompt);
            if (price > filter.maxPromptPrice)
                return false;
        }
        return true;
    });
}
