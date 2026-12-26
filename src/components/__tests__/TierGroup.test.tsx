import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Contestant } from '../../engine';
import { TierGroup } from '../common/TierGroup';

const CAST: Contestant[] = [
  { id: 'c-1', order: 0, name: 'Zora', photoDataUrl: 'data:image/webp;base64,UklGRh4AAABXRUJQ' },
  { id: 'c-2', order: 1, name: 'Amy' },
  { id: 'c-3', order: 2, name: 'Maya' },
];

describe('TierGroup', () => {
  it('preserves exact input order and renders subtle names beneath each portrait frame by default', () => {
    render(<TierGroup contestants={CAST} caption="Zora, Amy and Maya did amazing" />);

    const captions = screen.getAllByText(/^(Zora|Amy|Maya)$/);
    expect(captions.map((el) => el.textContent)).toEqual(['Zora', 'Amy', 'Maya']);
    expect(screen.getByText('Zora, Amy and Maya did amazing')).toBeInTheDocument();

    const img = document.querySelector('img');
    expect(img).toHaveAttribute('alt', '');
  });

  it('renders multiple caption lines in order for split lip sync tier summaries', () => {
    render(
      <TierGroup
        contestants={CAST.slice(0, 2)}
        captions={['Zora did good', 'Amy did below average']}
      />,
    );

    const line1 = screen.getByText('Zora did good');
    const line2 = screen.getByText('Amy did below average');
    expect(line1.compareDocumentPosition(line2) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('omits individual figcaptions and keeps avatar labels accessible when showNames=false', () => {
    const { container } = render(
      <TierGroup contestants={CAST} caption="Zora, Amy and Maya did good" showNames={false} />,
    );

    expect(container.querySelectorAll('figcaption')).toHaveLength(0);
    expect(screen.getByRole('img', { name: 'Zora' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Amy' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Maya' })).toBeInTheDocument();
  });

  it('applies --max-per-row CSS custom property defaulting to 4 and supports overrides', () => {
    const { container, rerender } = render(
      <TierGroup contestants={CAST} caption="Group caption" />,
    );
    const list = container.querySelector('[data-max-per-row]');
    expect(list).toHaveAttribute('data-max-per-row', '4');
    expect(list).toHaveStyle({ '--max-per-row': '4' });

    rerender(<TierGroup contestants={CAST} caption="Group caption" maxPerRow={3} />);
    expect(container.querySelector('[data-max-per-row]')).toHaveAttribute('data-max-per-row', '3');
    expect(container.querySelector('[data-max-per-row]')).toHaveStyle({ '--max-per-row': '3' });
  });

  it('returns null when both contestants and captions are empty', () => {
    const { container } = render(<TierGroup contestants={[]} captions={[]} />);
    expect(container.firstChild).toBeNull();
  });
});
