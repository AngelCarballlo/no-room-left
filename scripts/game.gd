extends Control

const Route = preload("res://scripts/route.gd")
const Carriage = preload("res://scripts/carriage.gd")
const INK := Color("#282f29")
const MUTED := Color("#606553")
const GREEN := Color("#566741")
const RUST := Color("#b95240")
const PALETTES := [Color("#f8ecd5"),Color("#eaf0e0"),Color("#e6f0ee")]
const SAVE_FILE := "user://metro.json"

var route := Route.new()
var carriage: Node3D
var backdrop: ColorRect
var view: SubViewportContainer
var title_label: Label
var meta: Label
var status: Label
var hint: Label
var trip: Label
var ready_button: Button
var pending: HBoxContainer
var track: HBoxContainer
var pause_layer: Panel
var undo: Button
var reduce_button: Button
var selected := -1
var selected_queue := -1
var reduced := false
var best := 0
var history := {}
var busy := false
var testing := false

func _ready() -> void:
	testing = "--capture" in OS.get_cmdline_user_args() or "--scene-test" in OS.get_cmdline_user_args()
	route.restart()
	if not testing:
		_load()
	_build_ui()
	carriage.setup(route.cells)
	selected_queue = 0 if route.waiting.size() else -1
	_refresh()

func _build_ui() -> void:
	backdrop = ColorRect.new()
	backdrop.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(backdrop)
	meta = _label(Vector2(24,43), Vector2(220,23), "Parada", 14, MUTED)
	meta.add_theme_font_override("font",SystemFont.new())
	title_label = _label(Vector2(22,70),Vector2(305,48),"Cocheras",35,INK)
	var pause := _button("Ⅱ",Vector2(324,50),Vector2(43,43),Color("#fff8e4"),INK,21)
	pause.tooltip_text = "Pausa y ajustes"
	pause.pressed.connect(func(): pause_layer.visible = true)
	track = HBoxContainer.new()
	track.position = Vector2(24,131)
	track.size=Vector2(342,25)
	track.add_theme_constant_override("separation",1)
	add_child(track)
	trip = _label(Vector2(24,167),Vector2(345,24),"",14,INK)
	view=SubViewportContainer.new()
	view.position = Vector2(0,194)
	view.size=Vector2(390,431)
	view.stretch=true
	view.mouse_default_cursor_shape=Control.CURSOR_POINTING_HAND
	add_child(view)
	var sub := SubViewport.new()
	sub.transparent_bg = true
	sub.own_world_3d = true
	sub.msaa_3d = Viewport.MSAA_2X
	sub.render_target_update_mode=SubViewport.UPDATE_ALWAYS
	view.add_child(sub)
	carriage=Carriage.new()
	sub.add_child(carriage)
	view.gui_input.connect(_hit)
	pending=HBoxContainer.new()
	pending.position=Vector2(22,627)
	pending.size=Vector2(346,43)
	pending.add_theme_constant_override("separation",5)
	add_child(pending)
	status=_label(Vector2(22,684),Vector2(346,28),"",20,INK,true)
	hint=_label(Vector2(22,716),Vector2(346,34),"",12,MUTED,true)
	hint.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	ready_button=_button("Cerrar puertas",Vector2(24,766),Vector2(342,52),GREEN,Color("#fff9e9"),17)
	ready_button.pressed.connect(_depart)
	undo=_button("↶",Vector2(324,166),Vector2(43,38),Color("#fff8e4"),INK,20)
	undo.tooltip_text="Deshacer la última jugada"
	undo.pressed.connect(_undo)
	pause_layer=Panel.new()
	pause_layer.position=Vector2(26,262)
	pause_layer.size=Vector2(338,306)
	pause_layer.add_theme_stylebox_override("panel",_style(Color("#fffae9"),Color("#b7ad88"),14))
	add_child(pause_layer)
	_label(Vector2(21,27),Vector2(286,45),"Pausa",32,INK,false,pause_layer)
	var resume:=_button("Continuar",Vector2(20,86),Vector2(297,45),GREEN,Color("#fff9e9"),16,pause_layer)
	resume.pressed.connect(func(): pause_layer.visible=false)
	reduce_button=_button("Reducir movimiento",Vector2(20,143),Vector2(297,45),Color("#efe7cb"),INK,15,pause_layer)
	reduce_button.pressed.connect(func():
		reduced=not reduced
		_refresh()
		_save())
	var restart_button:=_button("Empezar otra ronda",Vector2(20,200),Vector2(297,45),Color("#efe7cb"),INK,15,pause_layer)
	restart_button.pressed.connect(_replay)
	pause_layer.hide()

func _refresh(message: String = "") -> void:
	var stop: int = route.stop
	var scheme := Carriage.variant(stop)
	backdrop.color=PALETTES[scheme]
	carriage.weather(stop,reduced)
	meta.text="Mejor marca: %d" % best if route.finished else "Parada %d de 8" % (stop+1)
	title_label.text="Terminal" if route.finished else Route.STOPS[stop]
	title_label.add_theme_font_size_override("font_size",29 if title_label.text.length()>14 else 35)
	trip.text="Ha llegado 1 viajero" if route.delivered==1 else "Han llegado %d viajeros" % route.delivered
	undo.visible=not history.is_empty() and not route.finished
	for child: Node in track.get_children():
		track.remove_child(child)
		child.queue_free()
	for i in range(8):
		var marker := Label.new()
		marker.text=Carriage.MARKS[i]
		marker.tooltip_text=Route.STOPS[i]
		marker.size_flags_horizontal=Control.SIZE_EXPAND_FILL
		marker.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
		marker.vertical_alignment=VERTICAL_ALIGNMENT_CENTER
		marker.add_theme_font_size_override("font_size",19 if i==stop else 15)
		marker.add_theme_color_override("font_color",Carriage.COLORS[i].darkened(.18 if i==stop else .06))
		marker.add_theme_stylebox_override("normal",_style(Carriage.COLORS[i].lightened(.62) if i==stop else backlog_color(),Color.TRANSPARENT,8))
		track.add_child(marker)
	for child: Node in pending.get_children():
		pending.remove_child(child)
		child.queue_free()
	for i in range(route.waiting.size()):
		var dest: int = route.waiting[i]
		var b := Button.new()
		b.text="%s %s" % [Carriage.MARKS[dest],["Base","Paseo","Mercado","Cruce","Ribera","Nevada","Pinar","Terminal"][dest]]
		b.tooltip_text="Viaja hasta %s" % Route.STOPS[dest]
		b.size_flags_horizontal=Control.SIZE_EXPAND_FILL
		var sel: bool = i==selected_queue and selected<0
		_decoration(b,Carriage.COLORS[dest].lightened(.48 if sel else .72),INK,13)
		b.pressed.connect(_choose_waiting.bind(i))
		pending.add_child(b)
	carriage.highlight(route.cells,selected,selected_queue>=0 and selected<0,stop)
	reduce_button.text="Movimiento reducido: %s" % ("Sí" if reduced else "No")
	if route.finished:
		status.text="%d puntos" % route.score
		hint.text="%d viajeros entregados · Mejor marca: %d" % [route.delivered,best]
		ready_button.text="Jugar otra vez"
		return
	ready_button.text="Cerrar puertas"
	if not message.is_empty():
		status.text=message
		hint.text="Toca a quien bloquea la salida y luego un hueco libre."
	elif route.blocked()>0:
		status.text="Despeja el pasillo"
		hint.text="Mueve a quien estorba. Bajan los viajeros con el símbolo de esta parada."
	elif selected>=0:
		status.text="Mueve a este viajero"
		hint.text="Toca un hueco marcado en verde."
	elif selected_queue>=0:
		status.text="Sube 1" if route.waiting.size()==1 else "Suben %d" % route.waiting.size()
		hint.text="Toca un hueco del vagón. El símbolo indica su destino."
	else:
		status.text="La puerta está libre"
		hint.text="Puedes mover a alguien o cerrar las puertas."

func backlog_color() -> Color:
	return backdrop.color.darkened(.025)

func _hit(event: InputEvent) -> void:
	if busy or pause_layer.visible or route.finished:
		return
	if event is InputEventMouseButton and event.pressed and event.button_index==MOUSE_BUTTON_LEFT:
		_tap(carriage.hit(event.position))
		view.accept_event()

func _choose_waiting(index: int) -> void:
	if busy or pause_layer.visible or route.finished:
		return
	selected=-1
	selected_queue=index
	_refresh()

func _tap(index: int) -> void:
	if index<0 or index>=12 or busy or route.finished:
		return
	if route.cells[index]>=0:
		selected=-1 if selected==index else index
		selected_queue=-1
		_refresh()
		return
	var before: Dictionary = route.snapshot()
	if selected>=0 and route.move(selected,index):
		carriage.relocate(selected,index,reduced)
	elif selected_queue>=0 and route.board(index,selected_queue):
		carriage.place(index,route.cells[index],reduced)
	else:
		return
	history=before
	selected=-1
	selected_queue=0 if route.waiting.size() else -1
	_save()
	_refresh()
	_lock(.30)

func _depart() -> void:
	if busy or pause_layer.visible:
		return
	if route.finished:
		_replay()
		return
	var doors: Array = route.exits()
	if not route.depart():
		_refresh("Hay viajeros atrapados")
		return
	history={}
	selected=-1
	selected_queue=0 if route.waiting.size() else -1
	if route.finished:
		best=maxi(best,route.score)
	for option: Array in doors:
		carriage.exit_pair(option[0],option[1],reduced)
	_save()
	_refresh()
	_lock(.30)

func _lock(duration: float) -> void:
	if not reduced:
		busy=true
		get_tree().create_timer(duration).timeout.connect(func(): busy=false)

func _undo() -> void:
	if busy or history.is_empty() or not route.restore(history):
		return
	history={}
	carriage.setup(route.cells)
	selected=-1
	selected_queue=0 if route.waiting.size() else -1
	_refresh()
	_save()

func _replay() -> void:
	route.restart()
	carriage.setup(route.cells)
	history={}
	busy=false
	selected=-1
	selected_queue=0
	pause_layer.hide()
	_refresh()
	_save()

func _save() -> void:
	if testing:
		return
	var temp := SAVE_FILE+".tmp"
	var file := FileAccess.open(temp, FileAccess.WRITE)
	if file==null:
		return
	file.store_string(JSON.stringify({"format":1,"route":route.snapshot(),"best":best,"reduced":reduced}))
	file.close()
	DirAccess.rename_absolute(ProjectSettings.globalize_path(temp),ProjectSettings.globalize_path(SAVE_FILE))

func _load() -> void:
	if not FileAccess.file_exists(SAVE_FILE):
		return
	var parser := JSON.new()
	if parser.parse(FileAccess.get_file_as_string(SAVE_FILE)) != OK:
		return
	var json: Variant = parser.data
	if not json is Dictionary or json.get("format") != 1 or not json.get("route") is Dictionary:
		return
	if route.restore(json["route"]):
		var saved_best: Variant = json.get("best")
		if saved_best is float or saved_best is int:
			best=clampi(int(saved_best),0,100000)
		reduced=json.get("reduced")==true

func _label(pos: Vector2, dimensions: Vector2, content: String, size_: int, ink: Color, centered := false, where: Node = self) -> Label:
	var item := Label.new()
	item.position=pos
	item.size=dimensions
	item.text=content
	item.vertical_alignment=VERTICAL_ALIGNMENT_CENTER
	if centered:
		item.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	item.add_theme_color_override("font_color",ink)
	item.add_theme_font_size_override("font_size",size_)
	where.add_child(item)
	return item

func _button(content: String, pos: Vector2, dimensions: Vector2, paper: Color, ink: Color, size_: int, where: Node = self) -> Button:
	var item := Button.new()
	item.position=pos
	item.size=dimensions
	item.text=content
	_decoration(item,paper,ink,size_)
	where.add_child(item)
	return item

func _decoration(item: Button, paper: Color, ink: Color, size_: int) -> void:
	item.add_theme_font_size_override("font_size",size_)
	item.add_theme_color_override("font_color",ink)
	item.add_theme_color_override("font_hover_color",ink)
	item.add_theme_color_override("font_focus_color",ink)
	item.add_theme_color_override("font_pressed_color",ink)
	item.add_theme_stylebox_override("normal",_style(paper,Color.TRANSPARENT,9))
	item.add_theme_stylebox_override("hover",_style(paper.lightened(.08),Color.TRANSPARENT,9))
	item.add_theme_stylebox_override("pressed",_style(paper.darkened(.05),Color.TRANSPARENT,9))
	item.add_theme_stylebox_override("focus",_style(Color.TRANSPARENT,paper.darkened(.22),9))

func _style(paper: Color, border: Color, radius: int) -> StyleBoxFlat:
	var style := StyleBoxFlat.new()
	style.bg_color=paper
	style.set_corner_radius_all(radius)
	style.border_color=border
	style.set_border_width_all(0 if border.a==0 else 2)
	style.content_margin_left=9
	style.content_margin_right=9
	return style
