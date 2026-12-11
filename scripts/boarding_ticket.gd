extends Button

# Control silhouette is painted, while the parent Button retains native focus and touch.
const SELECTED := Color("#e6bc62")
var ticket_tone := Color("#f1e8cd")

func configure(mark: String, destination: String, color: Color, selected: bool) -> void:
	text = "%s  %s" % [mark, destination]
	button_pressed=selected
	ticket_tone=color
	custom_minimum_size=Vector2(82,44)
	focus_mode=Control.FOCUS_ALL
	clip_text=true
	alignment=HORIZONTAL_ALIGNMENT_CENTER
	for state in ["normal","pressed","hover","hover_pressed","focus"]:
		add_theme_stylebox_override(state,StyleBoxEmpty.new())
	for signal_ in [mouse_entered,mouse_exited,focus_entered,focus_exited]:
		if not signal_.is_connected(queue_redraw):
			signal_.connect(queue_redraw)
	queue_redraw()

func _draw() -> void:
	var tone := ticket_tone.lerp(Color.WHITE,.08) if is_hovered() else ticket_tone
	var w := size.x
	var h := size.y
	var mid := h*.5
	var contour := PackedVector2Array([
		Vector2(0,2),Vector2(w,2),Vector2(w,mid-5),Vector2(w-3.5,mid-3),
		Vector2(w-4.5,mid),Vector2(w-3.5,mid+3),Vector2(w,mid+5),Vector2(w,h-2),
		Vector2(0,h-2),Vector2(0,mid+5),Vector2(3.5,mid+3),Vector2(4.5,mid),
		Vector2(3.5,mid-3),Vector2(0,mid-5),
	])
	draw_colored_polygon(contour,tone)
	if button_pressed:
		draw_rect(Rect2(7,size.y-5,size.x-14,3),SELECTED)
		draw_rect(Rect2(2,3,size.x-4,size.y-6),SELECTED,false,1)
	if has_focus():
		draw_rect(Rect2(5,5,size.x-10,size.y-10),Color("#202b24"),false,1)
