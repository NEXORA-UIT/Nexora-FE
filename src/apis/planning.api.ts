import { apiClient } from "@/apis/client";
import type {
  BoardCalendarEntryDto,
  BoardCalendarResponse,
  BoardListViewListDto,
  BoardListViewResponse,
} from "@/types";

export const planningApi = {
  async getBoardCalendar(
    boardId: string,
    range?: { from?: string; to?: string }
  ): Promise<BoardCalendarEntryDto[]> {
    const response = await apiClient.get<BoardCalendarResponse>(`/boards/${boardId}/calendar`, {
      params: range,
    });
    return response.data.data ?? [];
  },

  async getBoardListView(boardId: string): Promise<BoardListViewListDto[]> {
    const response = await apiClient.get<BoardListViewResponse>(`/boards/${boardId}/list-view`);
    return response.data.data ?? [];
  },
};
