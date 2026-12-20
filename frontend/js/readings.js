export function readingValue({ value, unit }) {
  return unit ? value + ' ' + unit : value;
}

export function readingCard(reading, { compact = false } = {}) {
  const card = document.createElement('li');
  const name = document.createElement('span');
  const value = document.createElement('strong');
  card.className = 'reading-card';
  name.textContent = reading.test;
  value.textContent = readingValue(reading);
  card.append(name, value);

  if (!compact) {
    const context = document.createElement('span');
    context.className = 'muted';
    context.textContent = [
      reading.reference && 'Range: ' + reading.reference,
      reading.flag && 'Reported: ' + reading.flag,
      'Page ' + reading.page,
    ].filter(Boolean).join(' / ');
    card.append(context);
  }
  return card;
}
