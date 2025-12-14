import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { UserRole } from "@/lib/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Plus, MapPin, Users, Monitor, Edit, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/dialog";
import CreateRoomDialog from "./CreateRoomDialog";
import EditRoomDialog from "./EditRoomDialog";
import { SkeletonCard } from "@/components/ui/skeleton-card";

interface Room {
  id: string;
  name: string;
  location?: string;
  capacity: number;
  equipment?: string[];
  is_active: boolean;
}

const RoomList = ({ role }: { role: UserRole }) => {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(true);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [selectedRoom, setSelectedRoom] = useState<Room | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [roomToDelete, setRoomToDelete] = useState<Room | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const { toast } = useToast();

  const fetchRooms = async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('meeting_rooms')
        .select('*')
        .eq('is_active', true)
        .order('name');

      if (error) throw error;
      setRooms(data || []);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      console.error('Error fetching rooms:', errorMessage);
      toast({
        variant: "destructive",
        title: "Lỗi",
        description: "Không thể tải danh sách phòng"
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRooms();
  }, []);

  const handleEditClick = (room: Room) => {
    setSelectedRoom(room);
    setIsEditOpen(true);
  };

  const handleDeleteClick = (room: Room) => {
    setRoomToDelete(room);
    setDeleteConfirmOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!roomToDelete) return;

    try {
      setIsDeleting(true);
      const { error } = await supabase
        .from('meeting_rooms')
        .delete()
        .eq('id', roomToDelete.id);

      if (error) throw error;

      toast({
        title: "Thành công",
        description: `Phòng "${roomToDelete.name}" đã được xóa`
      });

      setDeleteConfirmOpen(false);
      setRoomToDelete(null);
      await fetchRooms();
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      console.error('Error deleting room:', errorMessage);
      toast({
        variant: "destructive",
        title: "Lỗi",
        description: "Không thể xóa phòng"
      });
    } finally {
      setIsDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {role === 'admin' && (
        <div className="flex justify-end">
          <Button onClick={() => setIsCreateOpen(true)} className="bg-primary hover:bg-primary/90">
            <Plus className="h-4 w-4 mr-2" />
            Thêm Phòng
          </Button>
        </div>
      )}

      {rooms.length === 0 ? (
        <Card>
          <CardContent className="pt-6 text-center text-muted-foreground">
            Chưa có phòng họp nào được tạo
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {rooms.map((room) => (
            <Card key={room.id} className="flex flex-col">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-lg flex-1 truncate">{room.name}</CardTitle>
                  <Badge variant="outline" className="whitespace-nowrap">Hoạt động</Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 flex-1">
                {room.location && (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <MapPin className="h-4 w-4 flex-shrink-0" />
                    {room.location}
                  </div>
                )}

                <div className="flex items-center gap-2 text-sm">
                  <Users className="h-4 w-4 flex-shrink-0" />
                  <span>Sức chứa: {room.capacity} người</span>
                </div>

                {room.equipment && room.equipment.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-sm">
                      <Monitor className="h-4 w-4 flex-shrink-0" />
                      Thiết bị:
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {room.equipment.map((item: string, idx: number) => (
                        <Badge key={idx} variant="secondary" className="text-xs">
                          {item}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>

              {role === 'admin' && (
                <div className="p-4 pt-2 border-t flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className="flex-1"
                    onClick={() => handleEditClick(room)}
                  >
                    <Edit className="h-4 w-4 mr-1" />
                    Sửa
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => handleDeleteClick(room)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      {role === 'admin' && (
        <>
          <CreateRoomDialog
            open={isCreateOpen}
            onOpenChange={setIsCreateOpen}
            onRoomCreated={fetchRooms}
          />

          {selectedRoom && (
            <EditRoomDialog
              open={isEditOpen}
              onOpenChange={setIsEditOpen}
              room={selectedRoom}
              onRoomUpdated={fetchRooms}
            />
          )}
        </>
      )}

      <AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Xác nhận xóa phòng</AlertDialogTitle>
            <AlertDialogDescription>
              Bạn có chắc chắn muốn xóa phòng <strong>{roomToDelete?.name}</strong> không? Hành động này không thể hoàn tác.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex gap-3 justify-end">
            <AlertDialogCancel>Hủy</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDelete}
              disabled={isDeleting}
              className="bg-destructive hover:bg-destructive/90"
            >
              {isDeleting ? "Đang xóa..." : "Xóa"}
            </AlertDialogAction>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default RoomList;
