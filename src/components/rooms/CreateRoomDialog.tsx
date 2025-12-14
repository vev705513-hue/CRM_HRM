import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Loader2 } from "lucide-react";

interface CreateRoomDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRoomCreated: () => void;
}

const CreateRoomDialog = ({ open, onOpenChange, onRoomCreated }: CreateRoomDialogProps) => {
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [capacity, setCapacity] = useState("1");
  const [equipment, setEquipment] = useState("");
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (!name.trim()) {
        toast({
          title: "Lỗi",
          description: "Tên phòng không được để trống",
          variant: "destructive"
        });
        setLoading(false);
        return;
      }

      const equipmentArray = equipment.split(',').map(e => e.trim()).filter(Boolean);

      const { error } = await supabase.from('meeting_rooms').insert({
        name: name.trim(),
        location: location.trim() || null,
        capacity: parseInt(capacity),
        equipment: equipmentArray.length > 0 ? equipmentArray : null,
        is_active: true
      });

      if (error) throw error;

      toast({
        title: "Thành công",
        description: "Phòng được tạo thành công"
      });

      onRoomCreated();
      onOpenChange(false);
      resetForm();
    } catch (error) {
      console.error('Error creating room:', error);
      toast({
        title: "Lỗi",
        description: "Không thể tạo phòng",
        variant: "destructive"
      });
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setName("");
    setLocation("");
    setCapacity("1");
    setEquipment("");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Tạo Phòng Họp Mới</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor="name">Tên phòng *</Label>
            <Input
              id="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ví dụ: Phòng họp A"
              required
            />
          </div>

          <div>
            <Label htmlFor="location">Vị trí</Label>
            <Input
              id="location"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Ví dụ: Tầng 2, Tòa A"
            />
          </div>

          <div>
            <Label htmlFor="capacity">Sức chứa *</Label>
            <Input
              id="capacity"
              type="number"
              min="1"
              value={capacity}
              onChange={(e) => setCapacity(e.target.value)}
              required
            />
          </div>

          <div>
            <Label htmlFor="equipment">Thiết bị (cách nhau bằng dấu phẩy)</Label>
            <Input
              id="equipment"
              value={equipment}
              onChange={(e) => setEquipment(e.target.value)}
              placeholder="Ví dụ: Máy chiếu, Bảng trắng, TV"
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Hủy
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Đang tạo...
                </>
              ) : (
                "Tạo phòng"
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default CreateRoomDialog;
