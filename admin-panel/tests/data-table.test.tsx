import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DataTable, type DataColumn } from '@/components/data-table/data-table';

interface SampleRow {
  id: string;
  name: string;
}

const columns: DataColumn<SampleRow>[] = [
  { key: 'name', header: 'Name', sortable: true, render: (r) => r.name }
];

describe('DataTable Component', () => {
  it('renders rows and handles search input', async () => {
    const user = userEvent.setup();
    const onSearch = vi.fn();

    render(
      <DataTable
        columns={columns}
        data={[{ id: '1', name: 'Lahore Mason Team' }]}
        rowKey={(r) => r.id}
        searchValue=""
        onSearchChange={onSearch}
        searchPlaceholder="Search teams..."
      />
    );

    expect(screen.getByText('Lahore Mason Team')).toBeInTheDocument();
    await user.type(screen.getByPlaceholderText('Search teams...'), 'Mason');
    expect(onSearch).toHaveBeenCalled();
  });

  it('renders empty state when data is empty', () => {
    render(<DataTable columns={columns} data={[]} rowKey={(r) => r.id} />);
    expect(screen.getByText('No records found')).toBeInTheDocument();
  });

  it('renders error state and triggers retry', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(<DataTable columns={columns} data={[]} rowKey={(r) => r.id} error="API timeout" onRetry={onRetry} />);

    expect(screen.getByText('API timeout')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /retry/i }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});
