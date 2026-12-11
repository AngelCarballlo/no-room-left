extends Control

const Route = preload("res://scripts/route.gd")
const Carriage = preload("res://scripts/carriage.gd")
const RailMap = preload("res://scripts/rail_map.gd")
const TrainScore = preload("res://scripts/train_score.gd")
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
var track: Control
var route_layer: Panel
var route_list: VBoxContainer
var route_button: Button
var peek_button: Button
var peek := false
var checks := {}
var records := {}
var pause_layer: Panel
var undo: Button
var reduce_button: Button
var music_button: Button
var train_score: Node
var music_on := true
var play_score := true
var selected := -1
var selected_queue := -1
var reduced := false
var best := 0
var history: Array[Dictionary] = []
var busy := false
var grabbed := -1
var pointer := -2
var moved := false
var testing := false

func _ready() -> void:
	var flags:=OS.get_cmdline_user_args()
	testing = "--capture" in flags or "--scene-test" in flags
	play_score=DisplayServer.get_name().to_lower()!="headless" and (not testing or "--score-test" in flags)
	route.restart()
	if not testing:
		_load()
	_build_ui()
	train_score=TrainScore.new()
	train_score.name="TrainScore"
	add_child(train_score)
	carriage.setup(route.cells)
	selected_queue = 0 if route.waiting.size() else -1
	_refresh()

func _build_ui() -> void:
	backdrop = ColorRect.new()
	backdrop.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(backdrop)
	meta = _label(Vector2(76,46), Vector2(212,24), "Parada", 13, MUTED)
	route_button=_button("1",Vector2(23,39),Vector2(41,39),GREEN,Color("#fff9e9"),17)
	route_button.tooltip_text="Cambiar de línea"
	route_button.pressed.connect(_open_lines)
	title_label = _label(Vector2(22,80),Vector2(347,43),"Cocheras",34,INK)
	var pause := _button("Ⅱ",Vector2(324,50),Vector2(43,43),Color("#fff8e4"),INK,21)
	pause.tooltip_text = "Pausa y ajustes"
	pause.pressed.connect(func():
		if busy: return
		_cancel_drag()
		pause_layer.visible = true)
	track=RailMap.new()
	track.position=Vector2(28,125)
	track.size=Vector2(334,34)
	track.mouse_filter=Control.MOUSE_FILTER_IGNORE
	add_child(track)
	trip=_label(Vector2(25,168),Vector2(196,24),"",12,INK)
	peek_button=_button("Ver siguiente",Vector2(221,162),Vector2(97,33),Color("#fff8e4"),INK,11)
	peek_button.pressed.connect(func():
		if busy or route.finished or pause_layer.visible or route_layer.visible: return
		peek=not peek
		_refresh())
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
	pause_layer.position=Vector2(26,238)
	pause_layer.size=Vector2(338,345)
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
	music_button=_button("Música",Vector2(20,200),Vector2(297,45),Color("#efe7cb"),INK,15,pause_layer)
	music_button.pressed.connect(func():
		music_on=not music_on
		_refresh()
		_save())
	var restart_button:=_button("Empezar otra ronda",Vector2(20,257),Vector2(297,45),Color("#efe7cb"),INK,15,pause_layer)
	restart_button.pressed.connect(_replay)
	pause_layer.hide()
	route_layer=Panel.new()
	route_layer.position=Vector2(22,210)
	route_layer.size=Vector2(346,431)
	route_layer.add_theme_stylebox_override("panel",_style(Color("#fff8e4"),Color("#bcac86"),13))
	add_child(route_layer)
	_label(Vector2(21,21),Vector2(280,40),"Elige línea",28,INK,false,route_layer)
	_label(Vector2(21,63),Vector2(300,25),"Retoma cada recorrido donde lo dejaste.",12,MUTED,false,route_layer)
	route_list=VBoxContainer.new()
	route_list.position=Vector2(20,103)
	route_list.size=Vector2(306,244)
	route_list.add_theme_constant_override("separation",10)
	route_layer.add_child(route_list)
	var back:=_button("Volver al vagón",Vector2(20,361),Vector2(306,45),GREEN,Color("#fff9e9"),15,route_layer)
	back.pressed.connect(func(): route_layer.hide())
	route_layer.hide()

func _open_lines() -> void:
	if busy or pause_layer.visible: return
	_cancel_drag()
	for child: Node in route_list.get_children():
		route_list.remove_child(child)
		child.queue_free()
	for id: String in Route.ROUTE_ORDER:
		var line: Dictionary = Route.LINES[id]
		var stats: Dictionary = records.get(id,{})
		var points:=int(stats.get("score",0))
		var note:= "   ·   %d pts" % points if points>0 else ""
		var b:=Button.new()
		b.text="%s   %s%s
%s
Dominio: todos · ≤%d cambios" % [line["badge"],line["name"],note,line["tag"],line["par"]]
		b.alignment=HORIZONTAL_ALIGNMENT_LEFT
		b.custom_minimum_size=Vector2(305,71)
		_decoration(b,Color(line["color"]).lightened(.65),INK,13)
		b.pressed.connect(_choose_line.bind(id))
		route_list.add_child(b)
	route_layer.show()

func _choose_line(id: String) -> void:
	if not Route.LINES.has(id): return
	route_layer.hide()
	if id==route.line_id: return
	checks[route.line_id]=route.snapshot()
	if not checks.has(id) or not route.restore(checks[id]):
		route.start_route(id)
	best=int(records.get(id,{}).get("score",0))
	history=[]
	selected=-1
	selected_queue=0 if route.waiting.size() else -1
	peek=false
	carriage.setup(route.cells)
	_refresh()
	_save()

func _refresh(message: String = "") -> void:
	var stop: int = route.stop
	var scheme := Carriage.variant(stop)
	backdrop.color=PALETTES[scheme]
	carriage.weather(stop,reduced)
	train_score.update_score(scheme,Route.ROUTE_ORDER.find(route.line_id),play_score and music_on)
	var line: Dictionary=route.spec()
	var name_: String=line["stops"][stop]
	var lcol:=Color(line["color"])
	meta.text="Línea %s  /  %s" % [line["badge"],"Terminal" if route.finished else "%d de 8" % (stop+1)]
	route_button.text=line["badge"]
	_decoration(route_button,lcol,Color("#fff9e9"),17)
	title_label.text=name_
	title_label.add_theme_font_size_override("font_size",29 if title_label.text.length()>14 else 34)
	var at:=stop+1 if peek and stop<7 else stop
	var paths: Dictionary=route.preview(at)
	var blocked:=0
	for k: int in paths:
		if paths[k].is_empty(): blocked+=1
	var allowed: Array=route.allowed_doors(at)
	var platform: String="Dos puertas" if allowed.size()==4 else ("Andén derecho" if allowed.has(5) else "Andén izquierdo")
	trip.text=platform+" · "+("%d sin salida" % blocked if blocked else ("%d bajan" % paths.size() if not paths.is_empty() else "paso libre"))
	track.refresh(stop,peek,lcol,route.finished)
	peek_button.text="Ver actual" if peek else "Ver siguiente"
	peek_button.visible=stop<7 and not route.finished
	undo.visible=not history.is_empty() and not route.finished
	for child: Node in pending.get_children():
		pending.remove_child(child)
		child.queue_free()
	for i in range(route.waiting.size()):
		var dest: int = route.waiting[i]
		var b := Button.new()
		b.text="%s %s" % [Carriage.MARKS[dest],line["short"][dest]]
		b.tooltip_text="Viaja hasta %s" % line["stops"][dest]
		b.size_flags_horizontal=Control.SIZE_EXPAND_FILL
		var sel: bool = i==selected_queue and selected<0
		_decoration(b,Carriage.COLORS[dest].lightened(.48 if sel else .72),INK,13)
		b.pressed.connect(_choose_waiting.bind(i))
		pending.add_child(b)
	carriage.highlight(route.cells,selected,selected_queue>=0 and selected<0,at)
	carriage.show_flow(paths,route.blocking_cells(at),allowed,peek)
	reduce_button.text="Movimiento reducido: %s" % ("Sí" if reduced else "No")
	music_button.text="Música: %s" % ("Sí" if music_on else "No")
	if route.finished:
		status.text=["Fin de línea","Trayecto cumplido","Vagón completo","Línea dominada"][route.medal()]
		var moves_text: String="1 cambio" if route.moves==1 else "%d cambios" % route.moves
		trip.text="Billete de llegada"
		hint.text="%d/%d viajeros · %s · Récord %d pts" % [route.delivered,route.total_passengers(),moves_text,best]
		ready_button.text="Repetir línea"
		return
	ready_button.text="Cerrar puertas"
	if not message.is_empty():
		status.text=message
		hint.text="Los asientos ocres cortan el paso. Mueve uno a un hueco libre."
	elif peek:
		status.text="Siguiente: %s" % String(line["short"][at])
		hint.text="Previsión con los viajeros que ya van a bordo."
	elif blocked>0:
		status.text="Despeja el pasillo"
		hint.text="Marca roja: no sale. Aro ocre: alguien le corta el paso."
	elif selected>=0:
		status.text="Mueve a este viajero"
		hint.text="Arrastra hasta un hueco verde o tócalo."
	elif selected_queue>=0:
		status.text="Sube 1" if route.waiting.size()==1 else "Suben %d" % route.waiting.size()
		hint.text="Toca un hueco del vagón. El símbolo indica su destino."
	else:
		status.text="La puerta está libre"
		hint.text="%d/%d viajeros · %d recolocados" % [route.delivered,route.total_passengers(),route.moves]

func backlog_color() -> Color:
	return backdrop.color.darkened(.025)

func _hit(event: InputEvent) -> void:
	if busy or pause_layer.visible or route_layer.visible or route.finished:
		return
	if event is InputEventScreenTouch:
		if event.canceled:
			if pointer==event.index:
				_cancel_drag()
		elif event.pressed:
			_grab(event.position,event.index)
		else:
			_drop(event.position,event.index)
		view.accept_event()
	elif event is InputEventScreenDrag and event.index==pointer:
		_aim_drag(event.position)
		view.accept_event()
	elif event is InputEventMouseButton and event.button_index==MOUSE_BUTTON_LEFT and event.device!=InputEvent.DEVICE_ID_EMULATION:
		if event.pressed:
			_grab(event.position,-1)
		else:
			_drop(event.position,-1)
		view.accept_event()
	elif event is InputEventMouseMotion and pointer==-1:
		_aim_drag(event.position)
		view.accept_event()

func _grab(at: Vector2, id: int) -> void:
	if pointer!=-2:
		return
	var index: int=carriage.hit(at)
	if index<0:
		return
	if route.cells[index]>=0:
		pointer=id
		grabbed=index
	_tap(index)

func _aim_drag(at: Vector2) -> void:
	var dest: int=carriage.hit(at)
	moved=moved or (dest>=0 and dest!=grabbed)
	carriage.preview_drop(dest if dest>=0 and route.cells[dest]<0 else -1)

func _drop(at: Vector2, id: int) -> void:
	if pointer!=id:
		return
	var source:=grabbed
	var dest: int=carriage.hit(at)
	var valid: bool=moved and dest>=0 and route.cells[dest]<0
	_cancel_drag()
	if valid:
		selected=source
		selected_queue=-1
		_tap(dest)

func _cancel_drag() -> void:
	grabbed=-1
	pointer=-2
	moved=false
	carriage.preview_drop(-1)

func _notification(what: int) -> void:
	if what==NOTIFICATION_APPLICATION_FOCUS_OUT and grabbed>=0 and is_instance_valid(carriage):
		_cancel_drag()
	if is_instance_valid(train_score):
		if what==NOTIFICATION_APPLICATION_PAUSED:
			train_score.set_suspended(true)
		elif what==NOTIFICATION_APPLICATION_RESUMED:
			train_score.set_suspended(false)

func _choose_waiting(index: int) -> void:
	if busy or pause_layer.visible or route_layer.visible or route.finished:
		return
	_cancel_drag()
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
		carriage.place(index,route.cells[index],route.boarding_door(index),reduced)
	else:
		return
	history.push_back(before)
	if history.size()>16: history.pop_front()
	selected=-1
	selected_queue=0 if route.waiting.size() else -1
	_save()
	_refresh()

func _depart() -> void:
	if busy or pause_layer.visible or route_layer.visible:
		return
	if route.finished:
		_replay()
		return
	_cancel_drag()
	var paths: Dictionary=route.preview(route.stop)
	if not route.depart():
		_refresh("Hay viajeros atrapados")
		return
	history=[]
	peek=false
	selected=-1
	selected_queue=0 if route.waiting.size() else -1
	if route.finished:
		_record_run()
	var animation:=0.0
	var leaving_order:=0
	for i: int in paths:
		animation=maxf(animation,carriage.exit_route(paths[i],reduced,minf(.075,.019*leaving_order)))
		leaving_order+=1
	_save()
	if reduced or animation==0.0:
		_refresh()
	if not reduced:
		busy=true
		get_tree().create_timer(maxf(.30,animation)).timeout.connect(func():
			busy=false
			if animation>0.0:
				_refresh())

func _undo() -> void:
	if busy or history.is_empty() or pause_layer.visible or route_layer.visible:
		return
	_cancel_drag()
	if not route.restore(history.pop_back()):
		return
	carriage.setup(route.cells)
	selected=-1
	selected_queue=0 if route.waiting.size() else -1
	_refresh()
	_save()

func _record_run() -> void:
	var record: Dictionary=records.get(route.line_id,{})
	var old_score:=int(record.get("score",-1))
	var old_moves:=int(record.get("moves",1000000))
	if route.score>old_score or (route.score==old_score and route.moves<old_moves):
		records[route.line_id]={"score":route.score,"moves":route.moves,"medal":route.medal()}
	best=maxi(best,route.score)

func _replay() -> void:
	_cancel_drag()
	route.restart()
	carriage.setup(route.cells)
	history=[]
	busy=false
	peek=false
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
	file.store_string(JSON.stringify({"format":2,"route":route.snapshot(),"best":best,"records":records,"checkpoints":checks,"reduced":reduced,"music":music_on}))
	file.close()
	DirAccess.rename_absolute(ProjectSettings.globalize_path(temp),ProjectSettings.globalize_path(SAVE_FILE))

func _load() -> void:
	if not FileAccess.file_exists(SAVE_FILE):
		return
	var parser := JSON.new()
	if parser.parse(FileAccess.get_file_as_string(SAVE_FILE)) != OK:
		return
	var json: Variant = parser.data
	if not json is Dictionary or not Route._integer(json.get("format"),1,2) or not json.get("route") is Dictionary:
		return
	if route.restore(json["route"]):
		var saved_best: Variant=json.get("best")
		if saved_best is float or saved_best is int:
			best=clampi(int(saved_best),0,100000)
		var incoming: Variant=json.get("records")
		if incoming is Dictionary:
			for id: String in Route.ROUTE_ORDER:
				var entry: Variant=incoming.get(id)
				if entry is Dictionary and Route._integer(entry.get("score"),0,100000) and Route._integer(entry.get("moves"),0,1000000) and Route._integer(entry.get("medal"),0,3):
					records[id]=entry
		if best>0 and not records.has(route.line_id):
			records[route.line_id]={"score":best,"moves":1000000,"medal":0}
		best=int(records.get(route.line_id,{}).get("score",best))
		var resumes: Variant=json.get("checkpoints")
		if resumes is Dictionary:
			for id: String in Route.ROUTE_ORDER:
				var checkpoint: Variant=resumes.get(id)
				var trial:=Route.new()
				if checkpoint is Dictionary and trial.restore(checkpoint) and trial.line_id==id:
					checks[id]=trial.snapshot()
		reduced=json.get("reduced")==true
		music_on=json.get("music",true)!=false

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
