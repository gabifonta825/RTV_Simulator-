import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ContestantAvatar } from '../common/ContestantAvatar';

const PHOTO_URL_A = 'data:image/webp;base64,UklGRh4AAABXRUJQ';
const PHOTO_URL_B = 'data:image/png;base64,iVBORw0KGgo=';

describe('ContestantAvatar', () => {
  it('renders a built-in head-and-shoulders silhouette SVG when no photoDataUrl is provided', () => {
    render(<ContestantAvatar name="Bianca" />);

    const silhouette = screen.getByRole('img', { name: 'Bianca' });
    expect(silhouette.tagName.toLowerCase()).toBe('svg');
    expect(screen.queryByRole('img', { name: 'Bianca' })?.getAttribute('src')).toBeNull();
  });

  it('renders an <img> element when photoDataUrl is provided', () => {
    render(<ContestantAvatar name="Bob" photoDataUrl={PHOTO_URL_A} />);

    const img = screen.getByRole('img', { name: 'Bob' });
    expect(img.tagName.toLowerCase()).toBe('img');
    expect(img).toHaveAttribute('src', PHOTO_URL_A);
    expect(img).toHaveAttribute('alt', 'Bob');
  });

  it('falls back to the silhouette SVG when image loading fails and recovers on a new URL', () => {
    const { rerender } = render(<ContestantAvatar name="Sasha" photoDataUrl={PHOTO_URL_A} />);

    const firstImg = screen.getByRole('img', { name: 'Sasha' });
    expect(firstImg.tagName.toLowerCase()).toBe('img');

    fireEvent.error(firstImg);

    const fallbackSvg = screen.getByRole('img', { name: 'Sasha' });
    expect(fallbackSvg.tagName.toLowerCase()).toBe('svg');

    rerender(<ContestantAvatar name="Sasha" photoDataUrl={PHOTO_URL_B} />);

    const recoveredImg = screen.getByRole('img', { name: 'Sasha' });
    expect(recoveredImg.tagName.toLowerCase()).toBe('img');
    expect(recoveredImg).toHaveAttribute('src', PHOTO_URL_B);
  });

  it('marks img and silhouette SVG decorative when decorative=true', () => {
    const { container, rerender } = render(
      <ContestantAvatar name="Symone" photoDataUrl={PHOTO_URL_A} decorative={true} />,
    );

    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    expect(img).toHaveAttribute('alt', '');
    expect(screen.queryByRole('img')).not.toBeInTheDocument();

    rerender(<ContestantAvatar name="Symone" decorative={true} />);

    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it.each(['sm', 'md', 'lg'] as const)('applies size attribute/class for "%s"', (size) => {
    const { container } = render(<ContestantAvatar name="Alaska" size={size} />);
    const frame = container.firstElementChild;
    expect(frame).toHaveAttribute('data-size', size);
  });
});
